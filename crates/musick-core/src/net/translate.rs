use std::time::Duration;

use anyhow::{Result, anyhow};
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::cache::TtlLruCache;
use crate::domain::{Lyrics, TranslatedLyrics};

use super::client::NetClient;
pub use super::translate_helpers::{
    DEFAULT_TRANSLATE_LANG, normalize_lang_code, parse_gtx_response,
};
use super::translate_helpers::{
    build_chunks, deduplicate_translatable, extract_detected_lang, parse_clients5_batch_response,
    parse_gtx_aligned, split_translated_paragraphs,
};

const MAX_BATCH_CHARS: usize = 1200;
const MAX_CACHE_ENTRIES: usize = 64;
const TRANSLATE_CACHE_TTL: Duration = Duration::from_hours(24);
const MAX_BISECT_DEPTH: u8 = 2;

#[derive(Clone)]
pub struct LyricsTranslator {
    net: NetClient,
    cache: TtlLruCache<(String, String), TranslatedLyrics>,
}

impl LyricsTranslator {
    pub fn new(net: NetClient) -> Self {
        Self {
            net,
            cache: TtlLruCache::new(MAX_CACHE_ENTRIES, TRANSLATE_CACHE_TTL),
        }
    }

    pub async fn translate(
        &self,
        lyrics: &Lyrics,
        target_lang: Option<&str>,
    ) -> Result<TranslatedLyrics> {
        self.translate_with_cancel(lyrics, target_lang, None).await
    }

    pub async fn translate_with_cancel(
        &self,
        lyrics: &Lyrics,
        target_lang: Option<&str>,
        cancel: Option<&CancellationToken>,
    ) -> Result<TranslatedLyrics> {
        let lang = normalize_lang_code(target_lang);
        let cache_key = (lyrics.track_id.clone(), lang.clone());

        if let Some(hit) = self.cache.get(&cache_key).await
            && (lyrics.synced.is_empty() || hit.synced_lines.len() == lyrics.synced.len())
        {
            return Ok(hit);
        }

        let mut detected_source_lang = None;
        let synced_lines = if lyrics.synced.is_empty() {
            Vec::new()
        } else {
            let source: Vec<&str> = lyrics.synced.iter().map(|l| l.text.as_str()).collect();
            let (translated, detected) = self.translate_lines(&source, &lang, cancel).await?;
            detected_source_lang = detected;
            translated
        };

        let plain_lines = if synced_lines.is_empty() {
            if let Some(ref plain) = lyrics.plain {
                let source: Vec<&str> = plain.lines().collect();
                let (translated, detected) = self.translate_lines(&source, &lang, cancel).await?;
                if detected_source_lang.is_none() {
                    detected_source_lang = detected;
                }
                translated
            } else {
                Vec::new()
            }
        } else {
            Vec::new()
        };

        let result = TranslatedLyrics {
            track_id: lyrics.track_id.clone(),
            target_lang: lang,
            detected_source_lang,
            synced_lines,
            plain_lines,
        };

        self.cache.put(cache_key, result.clone()).await;
        Ok(result)
    }

    pub async fn clear_cache(&self) {
        self.cache.clear().await;
    }

    async fn translate_lines(
        &self,
        lines: &[&str],
        target_lang: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<(Vec<String>, Option<String>)> {
        let mut output: Vec<String> = lines.iter().copied().map(ToString::to_string).collect();
        let (unique_lines, index_groups) = deduplicate_translatable(lines);

        if unique_lines.is_empty() {
            return Ok((output, None));
        }

        let chunks = build_chunks(&unique_lines, MAX_BATCH_CHARS);
        let mut detected_lang = None;

        for (chunk_idx, chunk) in chunks.into_iter().enumerate() {
            if cancel.is_some_and(CancellationToken::is_cancelled) {
                return Err(anyhow!("translation cancelled"));
            }
            if chunk_idx > 0 {
                sleep_cancelable(Duration::from_millis(120), cancel).await?;
            }
            let texts: Vec<&str> = chunk.iter().map(|(_, s)| s.as_str()).collect();
            let (translated, detected) =
                self.translate_batch(&texts, target_lang, cancel, 0).await?;
            if detected_lang.is_none() {
                detected_lang = detected;
            }
            for ((unique_idx, _), tr) in chunk.iter().zip(translated) {
                if let Some(orig_indices) = index_groups.get(*unique_idx) {
                    for &orig_idx in orig_indices {
                        if let Some(slot) = output.get_mut(orig_idx) {
                            slot.clone_from(&tr);
                        }
                    }
                }
            }
        }

        Ok((output, detected_lang))
    }

    async fn translate_batch(
        &self,
        texts: &[&str],
        target_lang: &str,
        cancel: Option<&CancellationToken>,
        depth: u8,
    ) -> Result<(Vec<String>, Option<String>)> {
        if texts.is_empty() {
            return Ok((Vec::new(), None));
        }

        if let Ok(val) = self
            .request_clients5_batch(texts, target_lang, cancel)
            .await
            && let Some(parsed) = parse_clients5_batch_response(&val, texts.len())
        {
            return Ok(parsed);
        }
        if cancel.is_some_and(CancellationToken::is_cancelled) {
            return Err(anyhow!("translation cancelled"));
        }

        if texts.len() == 1 {
            let val = self.request_gtx_raw(texts[0], target_lang, cancel).await?;
            let (one, detected) = parse_gtx_response(&val)
                .ok_or_else(|| anyhow!("invalid translation response payload"))?;
            let clean = one.lines().map(str::trim).collect::<Vec<_>>().join(" ");
            return Ok((vec![clean.trim().to_string()], detected));
        }

        let joined = texts.join("\n\n");
        let val = self.request_gtx_raw(&joined, target_lang, cancel).await?;
        let detected = extract_detected_lang(&val);

        if let Some(aligned) = parse_gtx_aligned(&val, texts.len()) {
            return Ok((aligned, detected));
        }
        if let Some((full, det)) = parse_gtx_response(&val) {
            if let Some(aligned) = split_translated_paragraphs(&full, texts.len()) {
                return Ok((aligned, detected.or(det)));
            }
            if depth >= MAX_BISECT_DEPTH {
                return Ok((best_effort_align(&full, texts), detected.or(det)));
            }
        }

        let mid = texts.len() / 2;
        sleep_cancelable(Duration::from_millis(160), cancel).await?;
        let (mut left, det_l) =
            Box::pin(self.translate_batch(&texts[..mid], target_lang, cancel, depth + 1)).await?;
        sleep_cancelable(Duration::from_millis(160), cancel).await?;
        let (right, det_r) =
            Box::pin(self.translate_batch(&texts[mid..], target_lang, cancel, depth + 1)).await?;
        left.extend(right);
        Ok((left, detected.or(det_l).or(det_r)))
    }

    async fn request_clients5_batch(
        &self,
        texts: &[&str],
        target_lang: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        let url = format!(
            "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl={}",
            urlencoding::encode(target_lang),
        );
        let form: Vec<(&str, &str)> = texts.iter().map(|t| ("q", *t)).collect();
        self.net.post_form_with_cancel(&url, &form, cancel).await
    }

    async fn request_gtx_raw(
        &self,
        text: &str,
        target_lang: &str,
        cancel: Option<&CancellationToken>,
    ) -> Result<Value> {
        let url = format!(
            "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={}&dt=t",
            urlencoding::encode(target_lang),
        );
        self.net
            .post_form_with_cancel(&url, &[("q", text)], cancel)
            .await
    }
}

async fn sleep_cancelable(delay: Duration, cancel: Option<&CancellationToken>) -> Result<()> {
    if let Some(tok) = cancel {
        tokio::select! {
            () = tok.cancelled() => Err(anyhow!("translation cancelled")),
            () = tokio::time::sleep(delay) => Ok(()),
        }
    } else {
        tokio::time::sleep(delay).await;
        Ok(())
    }
}

fn best_effort_align(full: &str, sources: &[&str]) -> Vec<String> {
    let parts: Vec<String> = full
        .replace("\r\n", "\n")
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .collect();
    sources
        .iter()
        .enumerate()
        .map(|(i, src)| parts.get(i).cloned().unwrap_or_else(|| (*src).to_string()))
        .collect()
}
