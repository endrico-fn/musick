use musick_core::domain::Lyrics;

#[test]
fn lrc_parser_and_active_line_tracking() {
    let raw = "[00:05.00]First line\n[00:12.50]<00:12.50>Second <00:13.20>line\n[00:20.00]\n";
    let parsed = Lyrics::parse_lrc(raw);
    assert_eq!(parsed.len(), 3);
    assert_eq!(parsed[0].time_ms, 5000);
    assert_eq!(parsed[0].words.len(), 0);
    assert_eq!(parsed[1].time_ms, 12500);
    assert_eq!(parsed[1].text, "Second line");
    assert_eq!(parsed[1].words.len(), 2);
    assert_eq!(parsed[1].words[1].time_ms, 13200);
    assert_eq!(parsed[2].text, "• • •");

    let lyrics = Lyrics {
        track_id: "x".to_string(),
        track_name: "Test".to_string(),
        artist_name: "Artist".to_string(),
        synced: parsed,
        plain: None,
        instrumental: false,
        source: "LRCLIB".to_string(),
    };
    assert_eq!(lyrics.active_line_index(4000), None);
    assert_eq!(lyrics.active_line_index(5000), Some(0));
    assert_eq!(lyrics.active_line_index(13000), Some(1));
}

#[test]
fn lrclib_lyricsfile_word_sync_parsing() {
    let raw = r"
version: '1.0'
metadata:
  title: Fifteen
  artist: Taylor Swift
  offset_ms: 100
  instrumental: false
lines:
- text: You take a deep breath
  start_ms: 16310
  end_ms: 19272
  words:
  - text: 'You '
    start_ms: 16310
  - text: 'take '
    start_ms: 16452
  - text: 'a '
    start_ms: 16560
  - text: 'deep '
    start_ms: 16646
  - text: breath
    start_ms: 17281
    end_ms: 17820
- text: こんにちは世界
  start_ms: 20000
  words:
  - text: こんにちは
    start_ms: 20000
  - text: 世界
    start_ms: 20750
";
    let parsed = Lyrics::parse_lyricsfile(raw);
    assert_eq!(parsed.len(), 2);
    assert_eq!(parsed[0].time_ms, 16_210);
    assert_eq!(parsed[0].end_ms, Some(19_172));
    assert_eq!(parsed[0].words.len(), 5);
    assert_eq!(parsed[0].words[0].text, "You ");
    assert_eq!(parsed[0].words[4].time_ms, 17_181);
    assert_eq!(parsed[0].words[4].end_ms, Some(17_720));
    assert_eq!(parsed[1].text, "こんにちは世界");
    assert_eq!(parsed[1].words[1].time_ms, 20_650);
    assert_eq!(Lyrics::parse_lyricsfile("not: [valid"), Vec::new());
}

#[test]
fn lyricsfile_rejects_mismatched_word_text_and_keeps_cjk_tight() {
    let raw = r"
lines:
- text: hello world
  start_ms: 1000
  end_ms: 2000
  words:
  - text: 'goodbye '
    start_ms: 1000
  - text: world
    start_ms: 1500
- text: こんにちは
  start_ms: 3000
  end_ms: 4000
  words:
  - text: こんにちは
    start_ms: 3000
";
    let parsed = Lyrics::parse_lyricsfile(raw);
    assert_eq!(parsed.len(), 2);
    // Mismatched word text must degrade to line-level instead of animating
    // timings that do not correspond to the displayed words.
    assert_eq!(parsed[0].words, Vec::new());
    assert_eq!(parsed[1].words.len(), 1);
    assert_eq!(parsed[1].words[0].text, "こんにちは");
}

#[test]
fn elrc_preserves_trailing_end_ms_and_ttml_parses_word_spans() {
    let elrc = "[00:10.00]<00:10.00>Stay <00:10.60>forever<00:13.40>\n";
    let parsed = Lyrics::parse_lrc(elrc);
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].end_ms, Some(13_400));
    assert_eq!(parsed[0].words.len(), 2);
    assert_eq!(parsed[0].words[1].end_ms, Some(13_400));

    let ttml = r#"<tt><body><div>
        <p begin="00:01.000" end="00:03.500"><span begin="00:01.000" end="00:01.800">Hold</span> <span begin="00:01.850" end="00:03.400">on &amp; stay</span></p>
        <p begin="4500ms" end="6200ms">A &amp;lt; B</p>
    </div></body></tt>"#;
    let ttml_lines = Lyrics::parse_ttml(ttml);
    assert_eq!(ttml_lines.len(), 2);
    assert_eq!(ttml_lines[0].time_ms, 1000);
    assert_eq!(ttml_lines[0].end_ms, Some(3500));
    assert_eq!(ttml_lines[0].text, "Hold on & stay");
    assert_eq!(ttml_lines[0].words.len(), 2);
    assert_eq!(ttml_lines[0].words[0].text, "Hold ");
    assert_eq!(ttml_lines[0].words[1].end_ms, Some(3400));
    assert_eq!(ttml_lines[1].time_ms, 4500);
    assert_eq!(ttml_lines[1].end_ms, Some(6200));
    assert_eq!(ttml_lines[1].text, "A &lt; B");
}

#[test]
fn lyricsfile_tolerates_minor_contraction_variance() {
    let raw = r"
lines:
- text: Don't stop believing now
  start_ms: 1000
  end_ms: 4000
  words:
  - text: 'Do not '
    start_ms: 1000
  - text: 'stop '
    start_ms: 1600
  - text: 'believing '
    start_ms: 2100
  - text: now
    start_ms: 3200
";
    let parsed = Lyrics::parse_lyricsfile(raw);
    assert_eq!(parsed.len(), 1);
    assert_eq!(parsed[0].words.len(), 4);
}
