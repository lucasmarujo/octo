// Back and forward through the tabs the user has opened: the overview, the pages and the agents.
// Mouse buttons 4 and 5 (the side buttons) step through them. Moving never adds to the history itself.

const LIMIT = 100;

export function createTabHistory(home) {
  let current = home;
  const back = [];
  const forward = [];
  let moving = false;

  return {
    // Records that the user is now on tab `id`. Called after every tab switch.
    note(id) {
      if (moving || id === current) return;
      back.push(current);
      if (back.length > LIMIT) back.shift();
      forward.length = 0;
      current = id;
    },
    // Steps one tab back (direction < 0) or forward (direction > 0). `canOpen` says whether a
    // remembered tab still exists; closed ones are skipped. Returns true when it moved.
    move(direction, canOpen, open) {
      if (moving) return false;
      const from = direction < 0 ? back : forward;
      const to = direction < 0 ? forward : back;
      while (from.length) {
        const id = from.pop();
        if (id === current || !canOpen(id)) continue;
        to.push(current);
        if (to.length > LIMIT) to.shift();
        moving = true;
        try {
          open(id);
        } finally {
          moving = false;
        }
        current = id;
        return true;
      }
      return false;
    },
  };
}
