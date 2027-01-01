// Teams as the original counts them. 0 is a player alone; 1 to 3 are the teams A, B and C.

/** Two sides or more; players alone and teams meet only if no team has two members (0x576fd0). */
export function teamsCanPlay(teams: number[]): boolean {
    const assigned = teams.filter(Boolean), different = new Set(assigned).size;
    if (teams.length < 2) return false;
    return assigned.length < teams.length ? different === assigned.length : different >= 2;
}

/** How many sides still play (0x572820). */
export const sidesPlaying = (players: { team?: number }[]): number =>
    new Set(players.map((one) => one.team || one)).size;

/** The team that the host gives to somebody new: the smallest, of equal ones the host's own, and
 *  with a single team in the room the one after it. 0 if nobody is in a team (0x574050). */
export function teamForNewcomer(members: ({ team?: number } | null)[], own: number): number {
    const counts = [0, 0, 0, 0];
    for (const member of members) if (member) counts[member.team ?? 0]++;
    const used = [1, 2, 3].filter((team) => counts[team]);
    const least = Math.min(...used.map((team) => counts[team]));
    const smallest = used.filter((team) => counts[team] === least);
    if (used.length === 1) return used[0] % 3 + 1;
    return smallest.includes(own) ? own : smallest[0] ?? 0;
}
