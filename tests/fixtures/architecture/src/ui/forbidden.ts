import { CopilotClient } from '@microsoft/copilot-sdk';
import type { SessionEvent } from '@microsoft/copilot-sdk';
import { patched } from '@microsoft/copilot-sdk/dist/client';
import { thing } from '../adapters/a/own';
import type { Thing2 } from '../adapters/a/own';
import { all } from '../adapters';
export * from '../adapters/b/thing';
type T = import('../adapters/a/own').Thing2;
