import assert from "node:assert/strict";
import test from "node:test";
import { teamsCanPlay, sidesPlaying, teamForNewcomer } from "../src/teams.ts";

test("a game needs two sides, and players alone meet only teams of one (0x576fd0)", () => {
    assert.equal(teamsCanPlay([0]), false);
    assert.equal(teamsCanPlay([0, 0]), true);
    assert.equal(teamsCanPlay([1, 1]), false);
    assert.equal(teamsCanPlay([1, 2]), true);
    assert.equal(teamsCanPlay([1, 1, 2]), true);
    assert.equal(teamsCanPlay([0, 1]), true);
    assert.equal(teamsCanPlay([0, 1, 1]), false);
});

test("a team counts as one side, a player alone as another (0x572820)", () => {
    assert.equal(sidesPlaying([{ team: 1 }, { team: 1 }]), 1);
    assert.equal(sidesPlaying([{ team: 1 }, { team: 1 }, {}, {}]), 3);
});

test("somebody new comes into the smallest team (0x574050)", () => {
    const team = (...teams) => teams.map((one) => ({ team: one }));
    assert.equal(teamForNewcomer(team(0, 0), 0), 0);
    assert.equal(teamForNewcomer(team(1, 1), 1), 2);
    assert.equal(teamForNewcomer(team(3), 3), 1);
    assert.equal(teamForNewcomer(team(1, 1, 2), 1), 2);
    assert.equal(teamForNewcomer(team(1, 2), 2), 2);
});
