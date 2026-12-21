export type AiPreset = string

export type AiProvider = {
  id: string
  name: string
  preset: AiPreset
  baseUrl: string
  apiKey: string
  model: string
  temperature?: number
}

export type AiPromptKey = "chat" | "write" | "polish" | "concise" | "formal" | "expand" | "fix"

export type AiPrompts = Partial<Record<AiPromptKey, string>>

export type AiConfig = {
  providers: AiProvider[]
  activeProviderId: string | null
  prompts: AiPrompts
}

export type AiMessage = {
  role: "system" | "user" | "assistant"
  content: string
}

export type AiMode = "chat" | "write" | "polish"

export type AiContextMode = "selection" | "document" | "none" | "paragraph" | "section"

export type AiPolishKind = "polish" | "concise" | "formal" | "expand" | "fix"

export type AiVendor = {
  id: string
  label: string
  /** Public site shown in picker hints. */
  site: string
  baseUrl: string
  needsKey: boolean
  /** Suggested model id; user always types the final model name. */
  defaultModel: string
  needsRoute?: boolean
}

/** OpenAI-compatible vendor presets (model id is free text). */
export const AI_VENDORS: AiVendor[] = [
  { id: "custom", label: "自定义配置", site: "", baseUrl: "", needsKey: true, defaultModel: "" },
  {
    id: "baidu",
    label: "Baidu Qianfan",
    site: "cloud.baidu.com",
    baseUrl: "https://qianfan.baidubce.com/v2",
    needsKey: true,
    defaultModel: "ernie-4.0-8k",
  },
  {
    id: "byteplus",
    label: "BytePlus",
    site: "byteplus.com",
    baseUrl: "https://ark.ap-southeast.bytepluses.com/api/v3",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "volcengine",
    label: "火山引擎",
    site: "volcengine.com",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    needsKey: true,
    defaultModel: "doubao-pro-32k",
  },
  {
    id: "longcat",
    label: "Longcat",
    site: "longcat.chat",
    baseUrl: "https://api.longcat.chat/openai",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "minimax",
    label: "MiniMax",
    site: "platform.minimax.cn",
    baseUrl: "https://api.minimax.chat/v1",
    needsKey: true,
    defaultModel: "MiniMax-Text-01",
  },
  {
    id: "openai",
    label: "OpenAI API",
    site: "platform.openai.com",
    baseUrl: "https://api.openai.com/v1",
    needsKey: true,
    defaultModel: "gpt-4o-mini",
  },
  {
    id: "qwencloud",
    label: "QwenCloud",
    site: "home.qwencloud.com",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    needsKey: true,
    defaultModel: "qwen-plus",
  },
  {
    id: "streamlake",
    label: "StreamLake",
    site: "streamlake.com",
    baseUrl: "https://api.streamlake.ai/v1",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "teleai",
    label: "TeleAI",
    site: "teleai.com.cn",
    baseUrl: "https://api.teleai.com.cn/v1",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "zhipu",
    label: "Zhipu GLM",
    site: "open.bigmodel.cn",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    needsKey: true,
    defaultModel: "glm-4-flash",
  },
  {
    id: "astron",
    label: "Astron Coding Plan",
    site: "maas.xfyun.cn",
    baseUrl: "https://maas-api.xfyun.cn/v1",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "bailing",
    label: "BaiLing",
    site: "developer.ant-ling.com",
    baseUrl: "https://api.ant-ling.com/v1",
    needsKey: true,
    defaultModel: "",
    needsRoute: true,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    site: "platform.deepseek.com",
    baseUrl: "https://api.deepseek.com/v1",
    needsKey: true,
    defaultModel: "deepseek-chat",
  },
  {
    id: "kimi",
    label: "Kimi",
    site: "platform.kimi.com",
    baseUrl: "https://api.moonshot.cn/v1",
    needsKey: true,
    defaultModel: "moonshot-v1-128k",
  },
  {
    id: "meta",
    label: "Meta Model API",
    site: "dev.meta.ai",
    baseUrl: "https://api.llama.com/compat/v1",
    needsKey: true,
    defaultModel: "Llama-4-Maverick-17B-128E",
  },
  {
    id: "mistral",
    label: "Mistral AI",
    site: "mistral.ai",
    baseUrl: "https://api.mistral.ai/v1",
    needsKey: true,
    defaultModel: "mistral-small-latest",
    needsRoute: true,
  },
  {
    id: "qianwenai",
    label: "千问AI平台",
    site: "platform.qianwenai.com",
    baseUrl: "https://platform.qianwenai.com/v1",
    needsKey: true,
    defaultModel: "qwen-plus",
  },
  {
    id: "stepfun",
    label: "StepFun",
    site: "platform.stepfun.com",
    baseUrl: "https://api.stepfun.com/v1",
    needsKey: true,
    defaultModel: "step-2-16k",
  },
  {
    id: "tencent",
    label: "腾讯云",
    site: "cloud.tencent.com",
    baseUrl: "https://api.hunyuan.cloud.tencent.com/v1",
    needsKey: true,
    defaultModel: "hunyuan-turbos-latest",
  },
  {
    id: "xiaomi",
    label: "Xiaomi MiMo",
    site: "platform.xiaomimimo.com",
    baseUrl: "https://api.xiaomimimo.com/v1",
    needsKey: true,
    defaultModel: "",
  },
  {
    id: "qwen",
    label: "通义千问",
    site: "dashscope.aliyun.com",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    needsKey: true,
    defaultModel: "qwen-plus",
  },
  {
    id: "ollama",
    label: "Ollama",
    site: "localhost",
    baseUrl: "http://127.0.0.1:11434/v1",
    needsKey: false,
    defaultModel: "llama3.2",
  },
  {
    id: "siliconflow",
    label: "SiliconFlow",
    site: "siliconflow.cn",
    baseUrl: "https://api.siliconflow.cn/v1",
    needsKey: true,
    defaultModel: "deepseek-ai/DeepSeek-V3",
  },
]

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `ai-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function getVendor(preset: AiPreset): AiVendor {
  return AI_VENDORS.find((item) => item.id === preset) ?? AI_VENDORS[0]
}

/** Create a provider entry; copies apiKey from an existing same-vendor row when possible. */
export function createProvider(
  preset: AiPreset = "custom",
  modelId?: string,
  existing: AiProvider[] = [],
): AiProvider {
  const vendor = getVendor(preset)
  const model = (modelId ?? vendor.defaultModel).trim()
  const sibling = existing.find((item) => item.preset === preset && item.apiKey.trim())
  return {
    id: newId(),
    name: model || vendor.label,
    preset,
    baseUrl: sibling?.baseUrl || vendor.baseUrl,
    apiKey: sibling?.apiKey ?? "",
    model,
    temperature: sibling?.temperature ?? 0.7,
  }
}

export function providerLabel(provider: AiProvider): string {
  const vendor = getVendor(provider.preset)
  const model = provider.model || provider.name
  if (provider.preset === "custom") return provider.name || model || vendor.label
  return model ? `${vendor.label} · ${model}` : vendor.label
}

export const CONTEXT_CHAR_LIMIT = 12_000
