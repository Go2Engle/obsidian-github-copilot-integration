import { value } from '../../core/other';
import type { Thing } from '../../core';
import { thing } from './own';
import type { Thing2 } from './own';
import { CopilotClient } from '@microsoft/copilot-sdk';
import type { SessionEvent } from '@microsoft/copilot-sdk';
import { Plugin } from 'obsidian';
import { readFile } from 'node:fs';
import * as path from 'path';
