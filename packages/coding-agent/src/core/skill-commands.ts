import { readFileSync } from "node:fs";
import { stripFrontmatter } from "../utils/frontmatter.ts";
import type { Skill } from "./skills.ts";

/** Parsed skill block from a user message. */
export interface ParsedSkillBlock {
	name: string;
	location: string;
	content: string;
	userMessage: string | undefined;
}

/** Parsed individual skill invocation from a user message. */
export interface ParsedSkillInvocation {
	name: string;
	location: string;
	content: string;
}

/** Parsed consecutive skill blocks from a user message. */
export interface ParsedSkillBlocks {
	skills: ParsedSkillInvocation[];
	userMessage: string | undefined;
}

/**
 * Parse consecutive skill blocks from the beginning of message text.
 * Returns null if the text doesn't start with at least one skill block.
 */
export function parseSkillBlocks(text: string): ParsedSkillBlocks | null {
	const skills: ParsedSkillInvocation[] = [];
	let offset = 0;
	const skillPattern = /<skill name="([^"]+)" location="([^"]+)">\n([\s\S]*?)\n<\/skill>/y;

	while (offset < text.length) {
		skillPattern.lastIndex = offset;
		const match = skillPattern.exec(text);
		if (!match) break;

		skills.push({
			name: match[1],
			location: match[2],
			content: match[3],
		});
		offset = skillPattern.lastIndex;
		if (text.slice(offset, offset + 2) === "\n\n") {
			offset += 2;
		}
	}

	if (skills.length === 0) return null;
	return {
		skills,
		userMessage: text.slice(offset).trim() || undefined,
	};
}

/**
 * Parse a single skill block from message text.
 * Returns null if the text doesn't contain exactly one leading skill block.
 */
export function parseSkillBlock(text: string): ParsedSkillBlock | null {
	const parsed = parseSkillBlocks(text);
	if (!parsed || parsed.skills.length !== 1) return null;
	const skill = parsed.skills[0];
	return {
		...skill,
		userMessage: parsed.userMessage,
	};
}

export interface ExpandSkillCommandsOptions {
	onError?: (skill: Skill, error: unknown) => void;
}

/**
 * Expand leading skill commands (/skill:name ...) to their full content.
 * Consecutive leading skill commands are all expanded; remaining text becomes the user prompt.
 */
export function expandSkillCommands(text: string, skills: Skill[], options: ExpandSkillCommandsOptions = {}): string {
	if (!text.startsWith("/skill:")) return text;

	const skillBlocks: string[] = [];
	let remaining = text;

	while (remaining.startsWith("/skill:")) {
		const match = remaining.match(/^\/skill:([^\s]+)(?:\s+|$)/);
		if (!match) return text;
		const skillName = match[1];
		const skill = skills.find((s) => s.name === skillName);
		if (!skill) return text;

		try {
			const content = readFileSync(skill.filePath, "utf-8");
			const body = stripFrontmatter(content).trim();
			skillBlocks.push(
				`<skill name="${skill.name}" location="${skill.filePath}">\nReferences are relative to ${skill.baseDir}.\n\n${body}\n</skill>`,
			);
		} catch (error) {
			options.onError?.(skill, error);
			return text;
		}

		remaining = remaining.slice(match[0].length).trimStart();
	}

	return remaining ? `${skillBlocks.join("\n\n")}\n\n${remaining}` : skillBlocks.join("\n\n");
}
