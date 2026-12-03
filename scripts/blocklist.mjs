// Words the Friends bot never plays by itself (make-botwords.mjs). Players can still spell them.
export const BLOCKED = new Set([
  'bitch', 'bastard', 'whore', 'pussy', 'penis', 'vagina', 'sexual', 'nigger', 'faggot', 'rapist', 'raped', 'kills', 'killer', 'murder',
  'suicide', 'corpse', 'drugs', 'abuse',
  // Shorter ones the bot's longer word list would otherwise reach.
  'sex', 'sexy', 'sexes', 'fuck', 'fucks', 'shit', 'shits', 'piss', 'pissed', 'cock', 'cocks', 'dick', 'dicks', 'tit', 'tits', 'titty', 'slut',
  'sluts', 'rape', 'rapes', 'raping', 'nazi', 'nazis', 'cunt', 'twat', 'wank', 'porn', 'porno', 'anal', 'anus', 'horny', 'nude', 'nudes',
  'naked', 'damn', 'crap', 'bitches', 'whores', 'kill', 'killed', 'killing', 'murders', 'murdered', 'dildo', 'semen', 'sperm', 'orgasm',
  'condom', 'drunk', 'heroin', 'cocaine', 'gun', 'guns', 'bomb', 'bombs', 'dead', 'death', 'die', 'dies', 'died', 'dying', 'hell',
]);
