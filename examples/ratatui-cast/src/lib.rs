//! Load an asciicast v2 file made by the remotion-ascii pipeline into ratatui `Text` frames.
//!
//! Each output event in these files redraws the whole screen ("\x1b[H" then rows split by "\r\n"),
//! so `ansi-to-tui` is enough. Casts recorded from real programs move the cursor around; for those,
//! feed the events into a terminal emulator such as the `avt` crate instead.
use ansi_to_tui::IntoText;
use ratatui::text::Text;
use std::time::Duration;

pub struct Cast {
    pub width: u16,
    pub height: u16,
    /// (time since start, frame)
    pub frames: Vec<(Duration, Text<'static>)>,
}

impl Cast {
    pub fn parse(src: &str) -> Result<Self, Box<dyn std::error::Error>> {
        let mut lines = src.lines();
        let header: serde_json::Value = serde_json::from_str(lines.next().ok_or("empty cast")?)?;
        let size = |k: &str| header[k].as_u64().map(|v| v as u16).ok_or(format!("header has no {k}"));
        let (width, height) = (size("width")?, size("height")?);
        let mut frames = Vec::new();
        for line in lines.filter(|l| !l.trim().is_empty()) {
            let (t, kind, data): (f64, String, String) = serde_json::from_str(line)?;
            if kind != "o" {
                continue;
            }
            let ansi = data.replace("\x1b[2J", "").replace("\x1b[H", "").replace('\r', "");
            frames.push((Duration::from_secs_f64(t), ansi.into_text()?));
        }
        if frames.is_empty() {
            return Err("cast has no output events".into());
        }
        Ok(Self { width, height, frames })
    }

    pub fn load(path: &str) -> Result<Self, Box<dyn std::error::Error>> {
        Self::parse(&std::fs::read_to_string(path)?)
    }

    /// Frame to show at `elapsed` since playback started, looping.
    pub fn frame_at(&self, elapsed: Duration) -> &Text<'static> {
        let len = self.frames.last().map(|(t, _)| *t).unwrap_or_default() + self.frame_gap();
        let t = Duration::from_secs_f64(elapsed.as_secs_f64() % len.as_secs_f64().max(f64::EPSILON));
        let i = self.frames.partition_point(|(ft, _)| *ft <= t).saturating_sub(1);
        &self.frames[i].1
    }

    fn frame_gap(&self) -> Duration {
        match self.frames.as_slice() {
            [(a, _), (b, _), ..] => *b - *a,
            _ => Duration::from_millis(33),
        }
    }
}
