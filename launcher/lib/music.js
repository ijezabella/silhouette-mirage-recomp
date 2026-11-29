'use strict';
// Chooses what the launcher plays. `files` = [{ name, ... }] found in the music folder(s).
// Every audio file plays; a lone file loops.
function pickTracks(files) {
  const sorted = files.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { tracks: sorted, loop: sorted.length === 1 };
}
module.exports = { pickTracks };
