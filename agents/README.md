# agents/

Instructions written for AI assistants. A person can read them too; they are
plain markdown.

| File                                   | Use it when                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [`../AGENTS.md`](../AGENTS.md)         | Always. The rules for working in this repo. Every assistant reads this first.                          |
| [`setup-runbook.md`](setup-runbook.md) | Standing up a new install. Every step, marked **Agent does** or **Human does**, with a check for each. |
| [`customizing.md`](customizing.md)     | Changing the platform for one church without breaking future updates.                                  |

## How to use these with your tool

- **Claude Code:** it reads `CLAUDE.md` and `AGENTS.md` automatically. Type
  `/setup` to run the runbook, `/update` to pull the latest template.
- **Cursor, Codex, Copilot, Gemini CLI, Windsurf, Aider:** they read
  `AGENTS.md` automatically. Say "read agents/setup-runbook.md and set this
  up for my church."
- **A chat assistant without file access (ChatGPT in a browser, for
  example):** paste `AGENTS.md` and `agents/setup-runbook.md` into the chat,
  then say "walk me through this; I will run the commands." It will still
  save you most of the typing.

## Links these docs refer to

| What                                                 | Link                                                    |
| ---------------------------------------------------- | ------------------------------------------------------- |
| Source and docs                                      | https://github.com/KingdomLab-team/church-system        |
| Report a bug                                         | https://github.com/KingdomLab-team/church-system/issues |
| Have Kingdom Lab set it up (one-time setup fee)      | https://www.kingdomlab.io/church-setup                  |
| Learn to run it yourself, with help (paid community) | https://www.kingdomlab.io/community                     |

The paid setup and the community are optional. Nothing in the platform depends on them, and there
is no support desk behind the project; it is free and community-maintained.
