use std::io::{self, BufRead, Write};

use crate::bots::AvatarStyle;
use crate::call;
use crate::pwa::protocol::{BridgeMsg, PhoneMsg};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Save {
    Never,
    Ask,
    Always,
}

#[derive(Debug, PartialEq)]
pub struct Drafting {
    pub ask: PhoneMsg,
    pub save: Save,
    pub avatar: Option<(String, String)>,
    pub target: Option<u64>,
}

fn confirmed(question: &str) -> io::Result<bool> {
    print!("{question} [y/N] ");
    io::stdout().flush()?;
    let mut answer = String::new();
    io::stdin().lock().read_line(&mut answer)?;
    Ok(matches!(answer.trim().to_ascii_lowercase().as_str(), "y" | "yes"))
}

impl Drafting {
    pub fn run(self, call: impl Fn(PhoneMsg) -> io::Result<Vec<BridgeMsg>>, json: bool) -> io::Result<()> {
        let replies = call(self.ask)?;
        let drafted = replies.iter().find_map(|reply| match reply {
            BridgeMsg::BotDraft { draft, notes } => Some((draft.clone(), notes.clone())),
            _ => None,
        });
        let Some((draft, notes)) = drafted else { return call::report(&replies, json) };
        let save = if json && self.save == Save::Ask { Save::Never } else { self.save };
        match save {
            Save::Never => return call::report(&replies, json),
            Save::Ask => {
                call::report(&replies, json)?;
                let question = match self.target {
                    Some(_) => "Apply this change to the bot?",
                    None => "Create this bot, off until you turn it on?",
                };
                if !confirmed(question)? {
                    println!("{}", if self.target.is_some() { "nothing was changed" } else { "nothing was created" });
                    return Ok(());
                }
            }
            Save::Always if !json => notes.iter().for_each(|note| eprintln!("note: {note}")),
            Save::Always => {}
        }
        if let Some(id) = self.target {
            return call::report(&call(PhoneMsg::UpdateBot { id, bot: draft })?, json);
        }
        let saved = call(PhoneMsg::SaveBot { bot: draft, off: true })?;
        let Some(id) = saved.iter().find_map(|reply| match reply {
            BridgeMsg::Bot(bot) => Some(bot.id),
            _ => None,
        }) else {
            return call::report(&saved, json);
        };
        let mut followed = Vec::new();
        if let Some((seed, color)) = self.avatar {
            let style = AvatarStyle::default();
            followed.extend(call(PhoneMsg::SetBotAvatar { id, seed: Some(seed), color: Some(color), style })?);
        }
        followed.extend(call(PhoneMsg::Bot { id })?);
        call::report(&followed, json)
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use super::*;
    use crate::bots::Draft;
    use crate::model::AgentKind;

    fn drafting(target: Option<u64>) -> Drafting {
        Drafting { ask: PhoneMsg::ReviseBot { id: 3, change: "x".into() }, save: Save::Always, avatar: None, target }
    }

    fn sent(drafting: Drafting) -> Vec<PhoneMsg> {
        let sent = RefCell::new(Vec::new());
        let draft = Draft::new("n", "i", AgentKind::Claude, "/w");
        drafting
            .run(
                |message| {
                    sent.borrow_mut().push(message);
                    Ok(vec![BridgeMsg::BotDraft { draft: draft.clone(), notes: Vec::new() }])
                },
                true,
            )
            .unwrap();
        sent.into_inner()
    }

    #[test]
    fn a_revision_updates_its_bot_in_one_call_and_never_creates_another() {
        let draft = Draft::new("n", "i", AgentKind::Claude, "/w");
        let messages = sent(drafting(Some(3)));
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[1], PhoneMsg::UpdateBot { id: 3, bot: draft });
    }

    #[test]
    fn a_revision_that_is_not_confirmed_changes_nothing() {
        let messages = sent(Drafting { save: Save::Never, ..drafting(Some(3)) });
        assert_eq!(messages, [PhoneMsg::ReviseBot { id: 3, change: "x".into() }]);
    }
}
