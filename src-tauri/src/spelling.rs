type Issue = (usize, usize, Vec<String>);

#[tauri::command]
pub async fn spell_languages() -> Vec<String> {
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(|| native::languages().unwrap_or_default())
        .await
        .unwrap_or_default();
    #[cfg(not(windows))]
    Vec::new()
}

#[tauri::command]
pub async fn spell_check(language: String, text: String) -> Result<Vec<Issue>, String> {
    if text.len() > 256_000 || language.len() > 64 {
        return Err("too-large".into());
    }
    #[cfg(windows)]
    return tauri::async_runtime::spawn_blocking(move || {
        native::check(&language, &text).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?;
    #[cfg(not(windows))]
    Err("unsupported".into())
}

#[cfg(windows)]
mod native {
    use super::Issue;
    use windows::{
        core::{Result, HSTRING, PWSTR},
        Win32::{Globalization::*, System::Com::*},
    };

    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            unsafe { CoUninitialize() }
        }
    }

    fn factory() -> Result<(Apartment, ISpellCheckerFactory)> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let guard = Apartment;
            Ok((
                guard,
                CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER)?,
            ))
        }
    }

    fn strings(list: IEnumString, limit: usize) -> Vec<String> {
        let mut output = Vec::new();
        unsafe {
            for _ in 0..limit {
                let mut entry = [PWSTR::null()];
                if list.Next(&mut entry, None).0 != 0 || entry[0].is_null() {
                    break;
                }
                let value = entry[0].to_string();
                CoTaskMemFree(Some(entry[0].0.cast()));
                if let Ok(value) = value {
                    output.push(value);
                }
            }
        }
        output
    }

    pub fn languages() -> Result<Vec<String>> {
        let (_guard, factory) = factory()?;
        unsafe {
            Ok(strings(factory.SupportedLanguages()?, 512)
                .into_iter()
                .filter(|tag| factory.CreateSpellChecker(&HSTRING::from(tag)).is_ok())
                .collect())
        }
    }

    pub fn check(language: &str, text: &str) -> Result<Vec<Issue>> {
        let (_guard, factory) = factory()?;
        let mut issues = Vec::new();
        unsafe {
            let checker = factory.CreateSpellChecker(&HSTRING::from(language))?;
            let input = HSTRING::from(text);
            let errors = checker.Check(&input)?;
            for _ in 0..120 {
                let mut error = None;
                errors.Next(&mut error).ok()?;
                let Some(error) = error else { break };
                let start = error.StartIndex()? as usize;
                let end = start + error.Length()? as usize;
                if end <= start || end > input.len() {
                    break;
                }
                let word = HSTRING::from_wide(&input[start..end]);
                let suggestions = checker
                    .Suggest(&word)
                    .map(|s| strings(s, 4))
                    .unwrap_or_default();
                issues.push((start, end, suggestions));
            }
        }
        Ok(issues)
    }
}

#[cfg(all(test, windows))]
#[test]
fn installed_dictionaries() {
    let tags = native::languages().unwrap();
    println!("Installed dictionaries: {tags:?}");
    for tag in tags {
        let issues = native::check(&tag, "hello speling").unwrap();
        println!("{tag}: {issues:?}");
    }
}
