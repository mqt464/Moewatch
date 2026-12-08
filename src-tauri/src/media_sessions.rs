pub trait MediaSession: PartialEq {
    fn playing(&self) -> bool;
    fn paused(&self) -> bool;
    fn pause(&self) -> bool;
    fn play(&self);
}

pub fn capture<S: MediaSession>(sessions: impl IntoIterator<Item = S>, held: &mut Vec<S>) {
    for session in sessions {
        if session.playing() && session.pause() { held.push(session); }
    }
}

pub fn prune<S: MediaSession>(held: &mut Vec<S>) {
    held.retain(|session| session.paused());
}

pub fn restore<S: MediaSession>(held: &mut Vec<S>, available: &[S]) {
    for session in held.drain(..) {
        if available.contains(&session) && session.paused() { session.play(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::Cell, rc::Rc};

    #[derive(Clone, PartialEq)]
    struct Fake { id: u32, state: Rc<Cell<u8>>, succeeds: bool, plays: Rc<Cell<u32>> }
    impl Fake {
        fn new(id: u32, state: u8) -> Self {
            Self { id, state: Rc::new(Cell::new(state)), succeeds: true, plays: Rc::new(Cell::new(0)) }
        }
    }
    impl MediaSession for Fake {
        fn playing(&self) -> bool { self.state.get() == 1 }
        fn paused(&self) -> bool { self.state.get() == 2 }
        fn pause(&self) -> bool { if self.succeeds { self.state.set(2); } self.succeeds }
        fn play(&self) { self.plays.set(self.plays.get() + 1); self.state.set(1); }
    }

    #[test]
    fn restores_only_successfully_interrupted_sessions_once() {
        let playing = Fake::new(1, 1);
        let paused = Fake::new(2, 2);
        let mut failed = Fake::new(3, 1);
        failed.succeeds = false;
        let all = vec![playing.clone(), paused.clone(), failed.clone()];
        let mut held = vec![];
        capture(all.clone(), &mut held);
        assert_eq!(held.len(), 1);
        restore(&mut held, &all);
        restore(&mut held, &all);
        assert_eq!(playing.plays.get(), 1);
        assert_eq!(paused.plays.get(), 0);
        assert_eq!(failed.plays.get(), 0);
    }

    #[test]
    fn manual_restart_and_disappeared_sessions_are_not_restored() {
        let restarted = Fake::new(1, 1);
        let disappeared = Fake::new(2, 1);
        let replacement = Fake::new(3, 2);
        let mut held = vec![];
        capture(vec![restarted.clone(), disappeared.clone()], &mut held);
        restarted.state.set(1);
        prune(&mut held);
        restarted.state.set(2);
        restore(&mut held, &[restarted.clone(), replacement.clone()]);
        assert_eq!(restarted.plays.get(), 0);
        assert_eq!(disappeared.plays.get(), 0);
        assert_eq!(replacement.plays.get(), 0);
        assert!(held.is_empty());
    }
}
