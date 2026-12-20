// Play a remotion-ascii .cast file in a loop, centered. Any key quits.
//   cargo run -- path/to/file.cast
use ratatui::crossterm::event::{self, Event};
use ratatui::layout::Rect;
use ratatui_cast::Cast;
use std::time::{Duration, Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let path = std::env::args().nth(1).ok_or("usage: ratatui-cast <file.cast>")?;
    let cast = Cast::load(&path)?;
    let mut term = ratatui::init();
    let start = Instant::now();
    let result = (|| -> std::io::Result<()> {
        loop {
            term.draw(|f| {
                let a = f.area();
                let (w, h) = (cast.width.min(a.width), cast.height.min(a.height));
                let area = Rect::new(a.x + (a.width - w) / 2, a.y + (a.height - h) / 2, w, h);
                f.render_widget(cast.frame_at(start.elapsed()), area);
            })?;
            if event::poll(Duration::from_millis(16))? && matches!(event::read()?, Event::Key(_)) {
                return Ok(());
            }
        }
    })();
    ratatui::restore();
    Ok(result?)
}
