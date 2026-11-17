/** Owns the bridge between scene events and an active game session. */
export class GameSession {
  constructor({ world, story, player, audio, ui }) {
    this.world = world; this.story = story; this.player = player;
    this.audio = audio; this.ui = ui; this.state = 'menu';
    world.onRoomChange = (id) => {
      if (this.state === 'play') story.onRoom(id);
    };
    story.paused = true;
  }

  setState(state) {
    this.state = state;
    this.story.paused = state !== 'play';
    this.player.enabled = state === 'play' && !this.story.flag.ended;
    this.audio?.setPaused?.(state === 'paused');
    this.ui?.setPaused?.(state === 'paused');
    if (state !== 'play') {
      if (this.player.clearInput) this.player.clearInput();
      else this.player.keys = {};
      this.ui?.prompt?.(null);
    }
  }

  start() {
    if (this.story.flag.ended) {
      this.story.reset();
      for (const door of this.world.doors || []) door?.setOpen(false, true);
    }
    this.setState('play');
    this.story.start();
    if (this.world.currentRoom) this.story.onRoom(this.world.currentRoom);
  }

  update(dt) {
    if (this.state === 'play') this.story.update(dt);
  }
}
