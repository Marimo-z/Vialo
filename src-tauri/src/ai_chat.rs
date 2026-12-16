use std::sync::atomic::Ordering;

use futures_util::{
    future::{AbortHandle, Abortable},
    StreamExt,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use crate::ai_config::{self, AiProvider};
use crate::state::AppState;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub messages: Vec<AiMessage>,
    /// Optional override; otherwise the active provider from ai.json is used.
    pub provider: Option<AiProvider>,
}

#[derive(Clone, Debug, Serialize)]
struct ChatPayload {
    model: String,
    messages: Vec<AiMessage>,
    stream: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    temperature: Option<f32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiChunkEvent {
    request_id: u64,
    text: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiDoneEvent {
    request_id: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiErrorEvent {
    request_id: u64,
    message: String,
}

fn chat_url(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.ends_with("/chat/completions") {
        trimmed.to_string()
    } else if trimmed.ends_with("/v1") {
        format!("{trimmed}/chat/completions")
    } else {
        format!("{trimmed}/v1/chat/completions")
    }
}

async fn run_stream(
    app: AppHandle,
    provider: AiProvider,
    messages: Vec<AiMessage>,
    request_id: u64,
) {
    let url = chat_url(&provider.base_url);
    let payload = ChatPayload {
        model: provider.model.clone(),
        messages,
        stream: true,
        temperature: provider.temperature,
    };

    let mut builder = reqwest::Client::new()
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&payload);
    if !provider.api_key.trim().is_empty() {
        builder = builder.bearer_auth(provider.api_key.trim());
    }

    let response = match builder.send().await {
        Ok(response) => response,
        Err(error) => {
            let _ = app.emit(
                "ai-error",
                AiErrorEvent {
                    request_id,
                    message: error.to_string(),
                },
            );
            return;
        }
    };

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        let message = if body.trim().is_empty() {
            format!("HTTP {status}")
        } else {
            format!("HTTP {status}: {body}")
        };
        let _ = app.emit(
            "ai-error",
            AiErrorEvent {
                request_id,
                message,
            },
        );
        return;
    }

    let mut stream = response.bytes_stream();
    let mut buffer = Vec::new();

    while let Some(item) = stream.next().await {
        let chunk = match item {
            Ok(chunk) => chunk,
            Err(error) => {
                let _ = app.emit(
                    "ai-error",
                    AiErrorEvent {
                        request_id,
                        message: error.to_string(),
                    },
                );
                return;
            }
        };
        buffer.extend_from_slice(&chunk);
        while let Some(index) = buffer.iter().position(|byte| *byte == b'\n') {
            let bytes: Vec<u8> = buffer.drain(..=index).collect();
            let line = String::from_utf8_lossy(&bytes);
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let data = trimmed
                .strip_prefix("data:")
                .map(str::trim)
                .unwrap_or(trimmed);
            if data == "[DONE]" {
                let _ = app.emit("ai-done", AiDoneEvent { request_id });
                return;
            }
            let Ok(event) = serde_json::from_str::<serde_json::Value>(data) else {
                continue;
            };
            // Only deltas: message.content would replay the whole answer.
            if let Some(text) = event
                .pointer("/choices/0/delta/content")
                .and_then(|v| v.as_str())
            {
                if !text.is_empty() {
                    let _ = app.emit(
                        "ai-chunk",
                        AiChunkEvent {
                            request_id,
                            text: text.to_string(),
                        },
                    );
                }
            }
            if let Some(reason) = event
                .pointer("/choices/0/finish_reason")
                .and_then(|v| v.as_str())
            {
                if reason == "stop" {
                    let _ = app.emit("ai-done", AiDoneEvent { request_id });
                } else {
                    let _ = app.emit(
                        "ai-error",
                        AiErrorEvent {
                            request_id,
                            message: format!("AI response ended before completion ({reason})."),
                        },
                    );
                }
                return;
            }
        }
    }

    let _ = app.emit(
        "ai-error",
        AiErrorEvent {
            request_id,
            message: "AI response ended before completion.".into(),
        },
    );
}

/// Validates provider, returns request id immediately, then streams events in the background.
pub async fn chat_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    request: AiChatRequest,
) -> Result<u64, String> {
    let provider = match request.provider {
        Some(provider) => provider,
        None => ai_config::active_provider(&app)?
            .ok_or_else(|| "No AI provider configured".to_string())?,
    };
    if provider.base_url.trim().is_empty() {
        return Err("Provider base URL is empty".into());
    }
    if provider.model.trim().is_empty() {
        return Err("Provider model is empty".into());
    }

    let (abort, registration) = AbortHandle::new_pair();
    let mut active = state.ai_stream.lock().map_err(|e| e.to_string())?;
    let request_id = state.ai_request_id.fetch_add(1, Ordering::SeqCst) + 1;
    if let Some((_, old)) = active.replace((request_id, abort)) {
        old.abort();
    }
    let messages = request.messages;
    tauri::async_runtime::spawn(async move {
        let _ = Abortable::new(
            run_stream(app, provider, messages, request_id),
            registration,
        )
        .await;
    });
    Ok(request_id)
}

pub fn cancel(state: &AppState, request_id: u64) -> Result<(), String> {
    let mut active = state.ai_stream.lock().map_err(|e| e.to_string())?;
    if active.as_ref().is_some_and(|(id, _)| *id == request_id) {
        if let Some((_, abort)) = active.take() {
            abort.abort();
        }
    }
    Ok(())
}
