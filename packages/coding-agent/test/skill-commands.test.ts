import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expandSkillCommands, parseSkillBlock, parseSkillBlocks } from "../src/core/skill-commands.ts";
import type { Skill } from "../src/core/skills.ts";
import { createSyntheticSourceInfo } from "../src/core/source-info.ts";

describe("skill commands", () => {
	let tempDir: string;

	beforeEach(() => {
		tempDir = join(tmpdir(), `pi-skill-commands-${Date.now()}-${Math.random().toString(36).slice(2)}`);
		mkdirSync(tempDir, { recursive: true });
	});

	afterEach(() => {
		rmSync(tempDir, { recursive: true, force: true });
	});

	function createSkill(name: string, body: string): Skill {
		const baseDir = join(tempDir, name);
		mkdirSync(baseDir, { recursive: true });
		const filePath = join(baseDir, "SKILL.md");
		writeFileSync(filePath, `---\nname: ${name}\ndescription: ${name} test skill.\n---\n\n${body}\n`, "utf-8");
		return {
			name,
			description: `${name} test skill.`,
			filePath,
			baseDir,
			sourceInfo: createSyntheticSourceInfo(filePath, { source: "test" }),
			disableModelInvocation: false,
		};
	}

	it("expands consecutive leading skill commands", () => {
		const skills = [
			createSkill("gws", "# GWS\n\nUse GWS."),
			createSkill("thread-phase", "# Thread Phase\n\nUse thread-phase."),
		];

		const expanded = expandSkillCommands("/skill:gws /skill:thread-phase review automations", skills);

		expect(expanded).toContain('<skill name="gws"');
		expect(expanded).toContain("# GWS");
		expect(expanded).toContain('<skill name="thread-phase"');
		expect(expanded).toContain("# Thread Phase");
		expect(expanded).toContain("review automations");
		expect(expanded).not.toContain("/skill:thread-phase");
	});

	it("returns the original text when a chained skill is unknown", () => {
		const skills = [createSkill("gws", "# GWS\n\nUse GWS.")];
		const text = "/skill:gws /skill:missing review automations";

		expect(expandSkillCommands(text, skills)).toBe(text);
	});

	it("parses multiple leading skill blocks for rendering", () => {
		const parsed = parseSkillBlocks(
			'<skill name="one" location="/one/SKILL.md">\none body\n</skill>\n\n<skill name="two" location="/two/SKILL.md">\ntwo body\n</skill>\n\nhello',
		);

		expect(parsed?.skills.map((skill) => skill.name)).toEqual(["one", "two"]);
		expect(parsed?.skills.map((skill) => skill.content)).toEqual(["one body", "two body"]);
		expect(parsed?.userMessage).toBe("hello");
	});

	it("keeps parseSkillBlock backward compatible for one skill block", () => {
		const parsed = parseSkillBlock('<skill name="one" location="/one/SKILL.md">\none body\n</skill>\n\nhello');

		expect(parsed).toEqual({
			name: "one",
			location: "/one/SKILL.md",
			content: "one body",
			userMessage: "hello",
		});
	});
});
