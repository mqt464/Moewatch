export type DiscordPlayback = {
  session: string;
  animeId: number;
  episode: number;
  time: number;
  duration: number;
  rate: number;
  paused: boolean;
  watchParty?: boolean;
};
