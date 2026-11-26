# Skills

Flat agent-skills library: every skill is its own directory with a `SKILL.md`
(YAML frontmatter `name` + `description`), plus whatever references, examples,
scripts and assets the upstream repo ships with it.

| Source | Skills |
|---|---:|
| [scottstts/Threejs-Awesome-Graphics-Agent-Skills](https://github.com/scottstts/Threejs-Awesome-Graphics-Agent-Skills) | 24 |
| [AftabIbrahimKazi/ai-dev-kit](https://github.com/AftabIbrahimKazi/ai-dev-kit) | 70 |
| [majidmanzarpour/threejs-game-skills](https://github.com/majidmanzarpour/threejs-game-skills) | 9 |
| [azakhary/nixie-fx](https://github.com/azakhary/nixie-fx) | 2 |
| [dgreenheck/webgpu-claude-skill](https://github.com/dgreenheck/webgpu-claude-skill) (via threejsresources.com) | 1 |

## Layout notes

- `threejs-*`, `nixie-fx-*`, `webgpu-threejs-tsl` were already `skills/<name>/SKILL.md`
  in their repos and are copied unchanged.
- `ai-dev-kit` ships `skills/<category>/<name>.md`; each one is installed per its own
  README convention as `<name>/SKILL.md`, with companion files (`<name>.*`) renamed
  alongside it. Command templates (`skills/commands/`), install/meta tooling,
  TypeScript sources and the media-harness `FINDINGS.md` / `prompt_rules.md` docs are
  not skills and were not installed.
- Upstream repo frameworks, example-gallery, tests and installers were not copied;
  only the skills and their own assets/references were.

To use with a tool that looks in a fixed location, point it at this folder or copy
the skill directories into e.g. `.claude/skills/`, `.agents/skills/` or
`.opencode/skills/`.
