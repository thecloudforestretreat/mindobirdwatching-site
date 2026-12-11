import assert from 'node:assert/strict';
import test from 'node:test';
import {clearStaffHandoff, createStaffHandoff, readStaffHandoff, saveStaffHandoff, splitStaffHandoff,
  STAFF_WHATSAPP_HANDOFF_PATH, WHATSAPP_CAPTION_LIMIT, WHATSAPP_REPLY_LIMIT} from '../admin/assets/js/staff-whatsapp-handoff.mjs';

const photo = '276dd14c-82a4-4708-af9a-c6c7af34fbcb';
const store = () => {
  const map = new Map();
  return {getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key)};
};

test('the same-tab handoff preserves bilingual markup and lines without putting draft data in the URL', () => {
  const storage = store();
  const draft = {reply: '*Tour de aves*\n\n*Precio:* $115\n¿Para qué fecha?', language: 'es', photoId: photo, photoName: 'Tucán'};
  saveStaffHandoff(storage, draft);
  const {expires, ...read} = readStaffHandoff(storage);
  assert.deepEqual(read, draft);
  assert.equal(readStaffHandoff(storage, expires), null);
  assert.equal(STAFF_WHATSAPP_HANDOFF_PATH, '/whatsapp-staging/?from=staff-info');
  clearStaffHandoff(storage);
  assert.equal(readStaffHandoff(storage), null);
});

test('photo captions and reply text preserve the entire draft at both length limits', () => {
  const exactCaption = 'a'.repeat(WHATSAPP_CAPTION_LIMIT);
  const longReply = 'b'.repeat(WHATSAPP_REPLY_LIMIT);
  assert.deepEqual(splitStaffHandoff({photoId: photo, reply: exactCaption}), {reply: '', caption: exactCaption});
  assert.deepEqual(splitStaffHandoff({photoId: photo, reply: longReply}), {reply: longReply, caption: ''});
  assert.deepEqual(splitStaffHandoff({reply: exactCaption}), {reply: exactCaption, caption: ''});
  assert.throws(() => createStaffHandoff({reply: longReply + 'b', language: 'en'}), RangeError);
  assert.throws(() => createStaffHandoff({reply: 'Hello', language: 'en', photoId: 'https://example.test/image.jpg'}), TypeError);
});
