#!/usr/bin/env node
/** The context review's CLI, which is the review's wizard: every argument goes to it. */
import { main } from '../review/wizard.ts';

await main(process.argv.slice(2));
