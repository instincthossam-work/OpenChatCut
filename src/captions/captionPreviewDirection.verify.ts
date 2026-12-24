// The preview hitbox must paint a cue in the same direction the render gives it.
// Otherwise selecting or dragging a caption in the editor snaps it to the other
// edge and the user cannot trust what they see.
import assert from 'node:assert/strict';
import { captionFlowStyle, captionPreviewDirection } from './renderStyles';
import { CAPTION_STYLE_BY_ID, FALLBACK_CAPTION_TEMPLATE } from './styles';

const preset = CAPTION_STYLE_BY_ID[FALLBACK_CAPTION_TEMPLATE];

// An Arabic cue reads right to left.
assert.equal(captionPreviewDirection(preset, 'مرحبا بالعالم'), 'rtl');
// Majority decides: an Arabic line with one Latin brand name stays RTL.
assert.equal(captionPreviewDirection(preset, 'اشترِ من OpenChatCut اليوم'), 'rtl');
// A Latin cue inside an Arabic project stays left to right.
assert.equal(captionPreviewDirection(preset, 'Welcome to OpenChatCut'), 'ltr');
// An empty cue must not flip the block.
assert.equal(captionPreviewDirection(preset, ''), 'ltr');

// An explicit direction beats detection, exactly as the render resolves it.
assert.equal(captionPreviewDirection({ ...preset, direction: 'rtl' }, 'Hello world'), 'rtl');
assert.equal(captionPreviewDirection({ ...preset, direction: 'ltr' }, 'مرحبا'), 'ltr');

// The flow style carries the same direction, so the hitbox aligns with the render.
assert.equal(captionFlowStyle(preset, 'rtl').direction, 'rtl');
assert.equal(captionFlowStyle(preset, 'ltr').direction, undefined);

console.log('captionPreviewDirection.verify: preview direction matches the render');
