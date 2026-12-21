type Issue = (usize, usize, Vec<String>);

fn is_english(tag: &str) -> bool {
    tag.split(['-', '_'])
        .next()
        .is_some_and(|lang| lang.eq_ignore_ascii_case("en"))
}

#[tauri::command]
pub async fn spell_languages() -> Vec<String> {
    #[cfg(any(windows, target_os = "macos"))]
    return tauri::async_runtime::spawn_blocking(|| native::languages().unwrap_or_default())
        .await
        .unwrap_or_default();
    #[cfg(not(any(windows, target_os = "macos")))]
    Vec::new()
}

#[tauri::command]
pub async fn spell_check(language: String, text: String) -> Result<Vec<Issue>, String> {
    if !is_english(&language) {
        return Err("english-only".into());
    }
    if text.len() > 256_000 || language.len() > 64 {
        return Err("too-large".into());
    }
    #[cfg(any(windows, target_os = "macos"))]
    return tauri::async_runtime::spawn_blocking(move || {
        native::check(&language, &text).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?;
    #[cfg(not(any(windows, target_os = "macos")))]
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
                .filter(|tag| super::is_english(tag))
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

#[cfg(target_os = "macos")]
mod native {
    use super::Issue;
    use objc2_app_kit::NSSpellChecker;
    use objc2_foundation::NSString;

    pub fn languages() -> Result<Vec<String>, String> {
        let languages = NSSpellChecker::sharedSpellChecker().availableLanguages();
        Ok(languages
            .to_vec()
            .iter()
            .map(|lang| lang.to_string())
            .filter(|tag| super::is_english(tag))
            .collect())
    }

    pub fn check(language: &str, text: &str) -> Result<Vec<Issue>, String> {
        let checker = NSSpellChecker::sharedSpellChecker();
        let tag = NSSpellChecker::uniqueSpellDocumentTag();
        let length = text.encode_utf16().count();
        let input = NSString::from_str(text);
        let language = NSString::from_str(language);
        let mut issues = Vec::new();
        let mut offset = 0;
        while offset < length && issues.len() < 120 {
            // SAFETY: the optional word count pointer may be null. NSString
            // and CodeMirror both measure the supplied offsets in UTF-16.
            let range = unsafe {
                checker.checkSpellingOfString_startingAt_language_wrap_inSpellDocumentWithTag_wordCount(
                    &input, offset as isize, Some(&language), false, tag, std::ptr::null_mut(),
                )
            };
            if range.length == 0
                || range.location < offset
                || range.location.saturating_add(range.length) > length
            {
                break;
            }
            let guesses = checker
                .guessesForWordRange_inString_language_inSpellDocumentWithTag(
                    range,
                    &input,
                    Some(&language),
                    tag,
                )
                .map(|words| {
                    words
                        .to_vec()
                        .iter()
                        .take(4)
                        .map(|word| word.to_string())
                        .collect()
                })
                .unwrap_or_default();
            offset = range.location + range.length;
            issues.push((range.location, offset, guesses));
        }
        checker.closeSpellDocumentWithTag(tag);
        Ok(issues)
    }
}

#[cfg(test)]
#[test]
fn english_tags_only() {
    assert!(is_english("en-US") && is_english("en_GB"));
    assert!(!is_english("zh-CN") && !is_english("english"));
}

#[cfg(all(test, any(windows, target_os = "macos")))]
#[test]
fn installed_dictionaries() {
    let tags = native::languages().unwrap();
    println!("Installed dictionaries: {tags:?}");
    for tag in tags {
        let issues = native::check(&tag, "hello speling").unwrap();
        println!("{tag}: {issues:?}");
    }
}
