// Headless check against a real pipeline file:
//   CAST_FILE=path/to/file.cast cargo test
use ratatui::{backend::TestBackend, style::Color, Terminal};
use ratatui_cast::Cast;
use std::time::Duration;

#[test]
fn draws_glyphs_and_colors_from_a_real_cast() {
    let path = std::env::var("CAST_FILE").expect("set CAST_FILE to a .cast made by the pipeline");
    let cast = Cast::load(&path).unwrap();
    assert!(cast.frames.len() > 1, "expected an animation");

    let mut term = Terminal::new(TestBackend::new(cast.width, cast.height)).unwrap();
    // Middle frame: first frames of an animation are often blank.
    let mid = cast.frames[cast.frames.len() / 2].0;
    term.draw(|f| f.render_widget(cast.frame_at(mid), f.area())).unwrap();
    let buf = term.backend().buffer();

    let ink: Vec<_> = buf.content.iter().filter(|c| c.symbol() != " ").collect();
    assert!(!ink.is_empty(), "frame has no glyphs");
    assert!(ink.iter().all(|c| matches!(c.fg, Color::Rgb(..))), "every glyph should carry a 24-bit color");
    // Every frame has the declared rows, and no row spills past the declared width.
    for (_, text) in &cast.frames {
        assert_eq!(text.lines.len(), cast.height as usize);
        assert!(text.lines.iter().all(|l| l.width() <= cast.width as usize));
    }

    // Looping: one full length later shows the same frame again.
    let gap = cast.frames[1].0 - cast.frames[0].0;
    let len = cast.frames.last().unwrap().0 + gap;
    assert_eq!(cast.frame_at(mid), cast.frame_at(mid + len + Duration::from_micros(1)));
}
