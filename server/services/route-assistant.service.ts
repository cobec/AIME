/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
  type ToolConfiguration,
  type ToolResultContentBlock,
} from '@aws-sdk/client-bedrock-runtime';
import config from '../config.js';
import {
  DEFAULT_ROUTE_BUFFER_NM, LayerToolInputError, MAX_NEARBY_RADIUS_NM, MAX_ROUTE_BUFFER_NM, aimeLayers, findFeatures,
  findNearby, findObstaclesAlongRoute, layerKeys, pointOfInterestKeys, type LayerQueryContext,
} from './aime-layers.service.js';

export interface RouteChatMessage {
  sender: 'user' | 'assistant';
  content: string;
}

export interface ProposedWaypoint {
  longitude: number;
  latitude: number;
}

export interface RouteProposal {
  message: string;
  waypoints: ProposedWaypoint[] | null;
  /** Short descriptions of the map layer lookups the assistant ran for this reply. */
  lookups: string[];
}

export type ConverseSender = (input: ConverseCommandInput, signal?: AbortSignal) => Promise<ConverseCommandOutput>;

export interface ProposeRouteOptions extends LayerQueryContext {
  send?: ConverseSender;
}

export class InvalidRouteRequestError extends Error {}
export class RouteAssistantUnavailableError extends Error {}

export const MAX_MESSAGES = 20;
export const MAX_MESSAGE_LENGTH = 4000;
const MAX_WAYPOINTS = 50;
const MAX_LATITUDE = 85.05112878;
/** Bounds Bedrock calls (and cost) per user message when the model chains lookups. */
const MAX_TOOL_ROUNDS = 6;
const MAX_TOOL_CALLS_PER_ROUND = 6;
const toolName = 'propose_route';

const layerList = layerKeys.map((key) => `${key} (${aimeLayers[key].title})`).join(', ');

const systemPrompt = `You are the AIME route drafting assistant. You help users turn instructions into an ordered drone route.
You can read these AIME map layers with lookup tools: ${layerList}.
- When the user names an airport, vertiport, fix, NAVAID, or AAM fix, use find_features to get its coordinates. Prefer an exact identifier match. If several features plausibly match, ask the user which one they mean and list the candidates.
- Use find_nearby when the user asks what is near a location, or to suggest intermediate points from the layers.
- Before proposing a route, call find_obstacles_along_route with the planned waypoints and mention the tallest or closest obstacles in your summary.
- Only use coordinates from lookups, from the user, or already established in this conversation. If a location can't be found, say so and ask for coordinates instead of guessing.
When you have enough information, call the ${toolName} tool with 2 to ${MAX_WAYPOINTS} waypoints in travel order, using decimal-degree longitude and latitude. Consecutive waypoints must differ, except that the first two or last two may repeat a location for a vertical takeoff or landing. You don't need to add those: AIME automatically stacks a climb point above the first waypoint and a descent point above the last one. Only add intermediate points when the user asks for them or they come from named features.
Do not assign altitudes. Never claim that a route is safe, obstacle-free, deconflicted, or authorized for flight: the layers may be incomplete, and the user must review the draft, altitudes, and airspace in AIME before saving.
Decline requests that are unrelated to drafting a route.`;

const pointSchema = {
  type: 'object',
  properties: {
    longitude: { type: 'number', minimum: -180, maximum: 180 },
    latitude: { type: 'number', minimum: -MAX_LATITUDE, maximum: MAX_LATITUDE },
  },
  required: ['longitude', 'latitude'],
};

const toolConfig: ToolConfiguration = {
  tools: [{
    toolSpec: {
      name: toolName,
      description: 'Propose an ordered list of route waypoints for the user to review on the AIME map.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'One to three sentences describing the proposed route and notable obstacles for the user.' },
            waypoints: { type: 'array', minItems: 2, maxItems: MAX_WAYPOINTS, items: pointSchema },
          },
          required: ['summary', 'waypoints'],
        },
      },
    },
  }, {
    toolSpec: {
      name: 'find_features',
      description: 'Search one AIME map layer by identifier or name (case-insensitive, partial match). Returns up to 10 matches with coordinates.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            layer: { type: 'string', enum: layerKeys },
            text: { type: 'string', description: 'Identifier or name text, for example "DCA", "Reagan", or "Tysons".' },
          },
          required: ['layer', 'text'],
        },
      },
    },
  }, {
    toolSpec: {
      name: 'find_nearby',
      description: `List airports, fixes, NAVAIDs, AAM fixes, and vertiports within a radius of a point, nearest first. For obstacles use find_obstacles_along_route.`,
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            ...pointSchema.properties,
            radius_nm: { type: 'number', minimum: 0.1, maximum: MAX_NEARBY_RADIUS_NM, description: 'Search radius in nautical miles. Defaults to 5.' },
            layers: { type: 'array', items: { type: 'string', enum: pointOfInterestKeys }, description: 'Layers to search. Defaults to all of them.' },
          },
          required: ['longitude', 'latitude'],
        },
      },
    },
  }, {
    toolSpec: {
      name: 'find_obstacles_along_route',
      description: 'List Obstacles layer features within a buffer of a path, tallest first, with each one\'s AGL and AMSL height in feet and distance from the path.',
      inputSchema: {
        json: {
          type: 'object',
          properties: {
            waypoints: { type: 'array', minItems: 2, maxItems: MAX_WAYPOINTS, items: pointSchema },
            buffer_nm: {
              type: 'number', minimum: 0.05, maximum: MAX_ROUTE_BUFFER_NM,
              description: `Distance either side of the path in nautical miles. Defaults to ${DEFAULT_ROUTE_BUFFER_NM}, matching AIME's route protection buffer.`,
            },
            min_agl_ft: { type: 'number', minimum: 0, maximum: 5000, description: 'Only include obstacles at least this tall above ground.' },
          },
          required: ['waypoints'],
        },
      },
    },
  }],
};

type LookupTool = (input: unknown, context: LayerQueryContext) => Promise<unknown>;
const lookupTools: Record<string, { run: LookupTool; describe: (input: Record<string, unknown>) => string }> = {
  find_features: {
    run: findFeatures,
    describe: ({ layer, text }) =>
      `Searched ${aimeLayers[layer as keyof typeof aimeLayers]?.title ?? 'a layer'} for "${String(text ?? '')}"`,
  },
  find_nearby: {
    run: findNearby,
    describe: ({ radius_nm }) => `Listed features within ${typeof radius_nm === 'number' ? radius_nm : 5} NM of a point`,
  },
  find_obstacles_along_route: {
    run: findObstaclesAlongRoute,
    describe: ({ buffer_nm }) =>
      `Checked the Obstacles layer within ${typeof buffer_nm === 'number' ? buffer_nm : DEFAULT_ROUTE_BUFFER_NM} NM of the route`,
  },
};

let defaultClient: BedrockRuntimeClient | undefined;
const sendWithBedrock: ConverseSender = (input, signal) => {
  defaultClient ??= new BedrockRuntimeClient({ region: config.bedrock.region });
  return defaultClient.send(new ConverseCommand(input), { abortSignal: signal });
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/** Validates the browser-supplied conversation; Bedrock requires alternating turns starting and ending with the user. */
export function parseChatHistory(body: unknown): RouteChatMessage[] {
  const messages = isRecord(body) ? body.messages : undefined;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES || messages.length % 2 === 0) {
    throw new InvalidRouteRequestError(`Send between 1 and ${MAX_MESSAGES} alternating messages, ending with the user.`);
  }
  return messages.map((message: unknown, index) => {
    const sender = index % 2 === 0 ? 'user' : 'assistant';
    if (!isRecord(message) || message.sender !== sender || typeof message.content !== 'string'
      || !message.content.trim() || message.content.length > MAX_MESSAGE_LENGTH) {
      throw new InvalidRouteRequestError(
        `Message ${index + 1} must be a non-empty ${sender} message of at most ${MAX_MESSAGE_LENGTH} characters.`);
    }
    return { sender, content: message.content };
  });
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function parseWaypoints(input: unknown): ProposedWaypoint[] {
  const candidates = isRecord(input) ? input.waypoints : undefined;
  if (!Array.isArray(candidates) || candidates.length < 2 || candidates.length > MAX_WAYPOINTS) {
    throw new RouteAssistantUnavailableError('The assistant proposed an invalid number of waypoints. Try rephrasing your request.');
  }
  const waypoints: ProposedWaypoint[] = [];
  for (const [index, point] of (candidates as unknown[]).entries()) {
    if (!isRecord(point) || !isCoordinate(point.longitude, 180) || !isCoordinate(point.latitude, MAX_LATITUDE)) {
      throw new RouteAssistantUnavailableError('The assistant proposed invalid coordinates. Try rephrasing your request.');
    }
    const previous = waypoints.at(-1);
    // A repeat of the first or last location is a vertical takeoff or landing point; AIME stacks it by altitude.
    const verticalEnd = index === 1 || index === candidates.length - 1;
    if (previous?.longitude === point.longitude && previous.latitude === point.latitude && !verticalEnd) {
      throw new RouteAssistantUnavailableError('The assistant proposed duplicate consecutive waypoints. Try rephrasing your request.');
    }
    waypoints.push({ longitude: point.longitude, latitude: point.latitude });
  }
  if (waypoints.every(({ longitude, latitude }) => longitude === waypoints[0].longitude && latitude === waypoints[0].latitude)) {
    throw new RouteAssistantUnavailableError('The assistant proposed a route without distinct locations. Try rephrasing your request.');
  }
  return waypoints;
}

/** Runs the lookups the model asked for and returns them as one Bedrock tool-result message. */
async function runLookups(toolUses: NonNullable<ContentBlock['toolUse']>[], context: LayerQueryContext, lookups: string[]) {
  const descriptions: (string | undefined)[] = [];
  const content: ContentBlock[] = await Promise.all(toolUses.map(async (toolUse, index): Promise<ContentBlock> => {
    const tool = toolUse.name ? lookupTools[toolUse.name] : undefined;
    const reply = (status: 'success' | 'error', result: ToolResultContentBlock): ContentBlock =>
      ({ toolResult: { toolUseId: toolUse.toolUseId, content: [result], status } });
    if (!tool) return reply('error', { text: `Unknown tool ${toolUse.name ?? ''}.` });
    if (index >= MAX_TOOL_CALLS_PER_ROUND) {
      return reply('error', { text: `Only ${MAX_TOOL_CALLS_PER_ROUND} lookups can run at once. Ask again after these finish.` });
    }
    const input = isRecord(toolUse.input) ? toolUse.input : {};
    try {
      const result = await tool.run(input, context);
      descriptions[index] = tool.describe(input);
      return reply('success', { json: result as ToolResultContentBlock.JsonMember['json'] });
    } catch (error) {
      if (context.signal?.aborted) throw error;
      if (!(error instanceof LayerToolInputError)) console.error(`Route assistant ${toolUse.name} lookup failed:`, error);
      descriptions[index] = `${tool.describe(input)} (failed)`;
      return reply('error', { text: error instanceof Error ? error.message : 'The lookup failed.' });
    }
  }));
  lookups.push(...descriptions.filter((description) => description !== undefined));
  return { role: 'user', content } satisfies Message;
}

/**
 * Asks Bedrock to either propose waypoints through the route tool or reply with a clarifying question.
 * The model may first call the read-only map layer lookups, using the signed-in user's ArcGIS token.
 */
export async function proposeRoute(history: RouteChatMessage[], options: ProposeRouteOptions): Promise<RouteProposal> {
  if (!config.bedrock.modelId) {
    throw new RouteAssistantUnavailableError('The route assistant is not configured. Set BEDROCK_MODEL_ID on the AIME server.');
  }
  const { send = sendWithBedrock, ...context } = options;
  const messages: Message[] = history.map(({ sender, content }) => ({ role: sender, content: [{ text: content }] }));
  const lookups: string[] = [];

  for (let round = 0; ; round++) {
    const output = await send({
      modelId: config.bedrock.modelId,
      system: [{ text: systemPrompt }],
      messages,
      toolConfig,
      inferenceConfig: { maxTokens: 4096 },
      ...(config.bedrock.guardrail ? { guardrailConfig: config.bedrock.guardrail } : {}),
    }, context.signal);

    if (output.stopReason === 'guardrail_intervened' || output.stopReason === 'content_filtered') {
      return { message: 'That request was blocked by the content policy. Try describing only the route you need.', waypoints: null, lookups };
    }

    const content = output.output?.message?.content ?? [];
    const text = content.map((block) => block.text ?? '').join('').trim();
    const toolUses = content.flatMap((block) => block.toolUse ? [block.toolUse] : []);
    const proposal = toolUses.find((toolUse) => toolUse.name === toolName);
    if (proposal) {
      const summary = isRecord(proposal.input) && typeof proposal.input.summary === 'string' ? proposal.input.summary.trim() : '';
      return { message: summary || text || 'Here is the proposed route.', waypoints: parseWaypoints(proposal.input), lookups };
    }
    if (toolUses.length) {
      if (round + 1 >= MAX_TOOL_ROUNDS) {
        throw new RouteAssistantUnavailableError('The assistant needed too many lookups for one request. Try a more specific request.');
      }
      messages.push({ role: 'assistant', content }, await runLookups(toolUses, context, lookups));
      continue;
    }
    if (!text) {
      throw new RouteAssistantUnavailableError('The assistant returned an empty reply. Try again.');
    }
    return { message: text, waypoints: null, lookups };
  }
}
