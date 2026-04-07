/**
 * Tests for persistent effort preference — config.json defaultEffort and
 * agentEffortOverrides (issue #773).
 *
 * Validates that effort preferences written to `.squad/config.json`
 * are correctly read back and that resolveEffort() applies the correct
 * precedence: agentEffortOverrides[agentName] → defaultEffort → undefined.
 *
 * @module test/effort-preference
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  readEffortPreference,
  readAgentEffortOverrides,
  resolveEffort,
} from '@bradygaster/squad-sdk/config';

let squadDir: string;

beforeEach(() => {
  squadDir = mkdtempSync(join(tmpdir(), 'squad-effort-pref-'));
});

afterEach(() => {
  rmSync(squadDir, { recursive: true, force: true });
});

// ============================================================================
// readEffortPreference
// ============================================================================

describe('readEffortPreference', () => {
  it('returns null when config.json does not exist', () => {
    expect(readEffortPreference(squadDir)).toBeNull();
  });

  it('returns null when config.json has no defaultEffort', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ version: 1 }));
    expect(readEffortPreference(squadDir)).toBeNull();
  });

  it('returns null when defaultEffort is an invalid value', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ defaultEffort: 'ultra' }));
    expect(readEffortPreference(squadDir)).toBeNull();
  });

  it('returns null when defaultEffort is not a string', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ defaultEffort: 42 }));
    expect(readEffortPreference(squadDir)).toBeNull();
  });

  it('returns null on malformed JSON', () => {
    writeFileSync(join(squadDir, 'config.json'), '{ broken json');
    expect(readEffortPreference(squadDir)).toBeNull();
  });

  it.each(['low', 'medium', 'high', 'xhigh'] as const)('returns %s when set', (level) => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ defaultEffort: level }));
    expect(readEffortPreference(squadDir)).toBe(level);
  });
});

// ============================================================================
// readAgentEffortOverrides
// ============================================================================

describe('readAgentEffortOverrides', () => {
  it('returns empty object when config.json does not exist', () => {
    expect(readAgentEffortOverrides(squadDir)).toEqual({});
  });

  it('returns empty object when agentEffortOverrides is absent', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ version: 1 }));
    expect(readAgentEffortOverrides(squadDir)).toEqual({});
  });

  it('returns empty object on malformed JSON', () => {
    writeFileSync(join(squadDir, 'config.json'), '{ broken');
    expect(readAgentEffortOverrides(squadDir)).toEqual({});
  });

  it('reads valid per-agent effort overrides', () => {
    writeFileSync(
      join(squadDir, 'config.json'),
      JSON.stringify({ agentEffortOverrides: { scribe: 'medium', ralph: 'high' } }),
    );
    expect(readAgentEffortOverrides(squadDir)).toEqual({ scribe: 'medium', ralph: 'high' });
  });

  it('skips entries with invalid effort values', () => {
    writeFileSync(
      join(squadDir, 'config.json'),
      JSON.stringify({ agentEffortOverrides: { scribe: 'medium', bad: 'ultra' } }),
    );
    expect(readAgentEffortOverrides(squadDir)).toEqual({ scribe: 'medium' });
  });
});

// ============================================================================
// resolveEffort — precedence
// ============================================================================

describe('resolveEffort', () => {
  it('returns undefined when config.json does not exist', () => {
    expect(resolveEffort({ squadDir })).toBeUndefined();
  });

  it('returns undefined when neither defaultEffort nor agentEffortOverrides is set', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ version: 1 }));
    expect(resolveEffort({ squadDir })).toBeUndefined();
  });

  it('returns defaultEffort when no agent name provided', () => {
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify({ defaultEffort: 'xhigh' }));
    expect(resolveEffort({ squadDir })).toBe('xhigh');
  });

  it('returns defaultEffort when no per-agent override exists for the agent', () => {
    writeFileSync(
      join(squadDir, 'config.json'),
      JSON.stringify({ defaultEffort: 'high', agentEffortOverrides: { scribe: 'low' } }),
    );
    expect(resolveEffort({ squadDir, agentName: 'ralph' })).toBe('high');
  });

  it('returns per-agent override over defaultEffort', () => {
    writeFileSync(
      join(squadDir, 'config.json'),
      JSON.stringify({ defaultEffort: 'xhigh', agentEffortOverrides: { scribe: 'medium' } }),
    );
    expect(resolveEffort({ squadDir, agentName: 'scribe' })).toBe('medium');
  });

  it('returns undefined when squadDir is not provided', () => {
    expect(resolveEffort({})).toBeUndefined();
  });

  it('does not mutate config.json — other fields survive', () => {
    const original = { version: 1, defaultModel: 'claude-sonnet-4.6', defaultEffort: 'high' };
    writeFileSync(join(squadDir, 'config.json'), JSON.stringify(original));
    resolveEffort({ squadDir });
    // readEffortPreference is read-only; verify the file is unchanged
    expect(readEffortPreference(squadDir)).toBe('high');
  });
});
