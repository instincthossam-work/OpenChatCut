import type { AgentToolSchema } from '../../tool-schema';

export const BACKGROUND_REMOVAL_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'remove_background',
    description: [
      'Remove the background behind people in a video or image (green-screen style cutout) on-device and offline',
      'with the bundled MediaPipe selfie segmenter. Produces a NEW media-pool asset with real alpha',
      '(WebM VP9/VP8 with alpha for video, PNG for images); audio is kept. Works best on people/talking heads,',
      'not on arbitrary objects. Runs sequentially at low resolution with feathered, temporally smoothed edges;',
      'long clips take time (roughly real-time or slower on a weak laptop) and only one removal runs at a time.',
      'Pass itemId (timeline clip) or assetId (media pool). With itemId, replaceClip=true also swaps that clip onto',
      'the cut-out in the same single undo step; place a background clip on a lower track to show through.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        itemId: { type: 'string', description: 'Timeline video/image clip id (prefix ok). Takes precedence over assetId.' },
        assetId: { type: 'string', description: 'Media-pool video/image asset id (prefix ok).' },
        replaceClip: {
          type: 'boolean',
          description: 'Only with itemId: replace the clip source with the cut-out (one undo step). Default false (just adds the asset).',
        },
      },
    },
  },
];

export const BACKGROUND_REMOVAL_TOOL_NAMES = new Set(BACKGROUND_REMOVAL_TOOL_SCHEMAS.map((tool) => tool.name));
