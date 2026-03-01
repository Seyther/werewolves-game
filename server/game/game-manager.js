const Player = require('./player');
const BotAI = require('./bot-ai');
const { Roles } = require('./roles');

class GameManager {
    constructor() {
        this.players = [];
        this.state = 'Lobby'; // Lobby, Roles Distributed, Night Phase, Day Phase, Voting, Game Over
        this.dayCount = 0;
        this.nightActions = {}; // e.g. { botId1: targetId, botId2: targetId }
        this.votes = {}; // e.g. { voterId: targetId }
        this.winner = null;
        this.phaseEndTime = null;
        this.runoffCandidates = null; // IDs of tied candidates during a runoff
        this.MAX_PLAYERS = 12;
    }

    addPlayer(id, name, isBot = false) {
        if (this.players.length >= this.MAX_PLAYERS) return false;
        if (this.state !== 'Lobby') return false;

        const newPlayer = new Player(id, name, isBot);
        this.players.push(newPlayer);
        return true;
    }

    removePlayer(id) {
        this.players = this.players.filter(p => p.id !== id);
        // If game is running and player leaves, handle it (e.g., they die)
    }

    resetToLobby() {
        this.state = 'Lobby';
        this.dayCount = 0;
        this.nightActions = {};
        this.votes = {};
        this.winner = null;
        this.phaseEndTime = null;
        this.runoffCandidates = null;
        this.players.forEach(p => {
            p.role = null;
            p.isAlive = true;
        });
    }

    getAlivePlayers() {
        return this.players.filter(p => p.isAlive);
    }

    getPlayerById(id) {
        return this.players.find(p => p.id === id);
    }

    startGame() {
        if (this.players.length < 5) return false; // Minimum players

        this.assignRoles();
        this.state = 'Roles Distributed';
        return true;
    }

    assignRoles() {
        // Requested Distribution: 3 Werewolves, 2 Seers, 1 Doctor, rest Villagers
        const totalPlayers = this.players.length;

        // Adjust distribution if totalPlayers < 12 to make it playable
        let werewolfCount = Math.floor(totalPlayers / 4) || 1;
        if (totalPlayers >= 10) werewolfCount = 3;

        let seerCount = totalPlayers >= 8 ? 2 : (totalPlayers >= 5 ? 1 : 0);
        let doctorCount = totalPlayers >= 6 ? 1 : 0;

        let rolePool = [];
        for (let i = 0; i < werewolfCount; i++) rolePool.push(Roles.WEREWOLF);
        for (let i = 0; i < seerCount; i++) rolePool.push(Roles.SEER);
        for (let i = 0; i < doctorCount; i++) rolePool.push(Roles.DOCTOR);

        while (rolePool.length < totalPlayers) {
            rolePool.push(Roles.VILLAGER);
        }

        // Shuffle role pool
        for (let i = rolePool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [rolePool[i], rolePool[j]] = [rolePool[j], rolePool[i]];
        }

        // Assign roles
        this.players.forEach((player, index) => {
            player.role = rolePool[index];
        });
    }

    startNightPhase() {
        this.state = 'Night Phase';
        this.dayCount++;
        this.nightActions = {};
    }

    triggerBotNightActions() {
        if (this.state !== 'Night Phase') return;

        this.getAlivePlayers().filter(p => p.isBot).forEach(bot => {
            const action = BotAI.getNightAction(bot, this.getAlivePlayers());
            if (action) {
                this.registerNightAction(bot.id, action);
            }
        });
    }

    registerNightAction(playerId, targetId) {
        if (this.state !== 'Night Phase') return false;
        this.nightActions[playerId] = targetId;
        return true;
    }

    resolveNight() {
        let killedPlayerId = null;
        let protectedPlayerId = null;

        // Collect all Werewolf votes
        const werewolfVotes = {};
        const werewolves = this.getAlivePlayers().filter(p => p.role === Roles.WEREWOLF);

        werewolves.forEach(ww => {
            const vote = this.nightActions[ww.id];
            if (vote) {
                werewolfVotes[vote] = (werewolfVotes[vote] || 0) + 1;
            }
        });

        // Determine who gets killed by werewolves
        let maxVotes = 0;
        for (const [targetId, votes] of Object.entries(werewolfVotes)) {
            if (votes > maxVotes) {
                maxVotes = votes;
                killedPlayerId = targetId;
            }
        }

        // Doctor protection
        const doctorResults = {}; // { doctorId: { protectedPlayerId, successful } }
        const doctors = this.getAlivePlayers().filter(p => p.role === Roles.DOCTOR);
        doctors.forEach(doc => {
            const targetId = this.nightActions[doc.id];
            if (targetId) {
                protectedPlayerId = targetId;
                doctorResults[doc.id] = { protectedPlayerId: targetId, successful: false };
            }
        });

        // Collect Seer investigations
        const seerResults = {}; // { seerId: { targetId, role } }
        const seers = this.getAlivePlayers().filter(p => p.role === Roles.SEER);
        seers.forEach(seer => {
            const targetId = this.nightActions[seer.id];
            if (targetId) {
                const targetPlayer = this.getPlayerById(targetId);
                if (targetPlayer) {
                    seerResults[seer.id] = {
                        targetId,
                        role: targetPlayer.role
                    };
                }
            }
        });

        const killedPlayer = this.getPlayerById(killedPlayerId);

        if (killedPlayerId && protectedPlayerId !== killedPlayerId) {
            if (killedPlayer) {
                killedPlayer.isAlive = false;
            }
        } else if (killedPlayerId && protectedPlayerId === killedPlayerId) {
            // Successful protection! Mark it
            for (const docId of Object.keys(doctorResults)) {
                if (doctorResults[docId].protectedPlayerId === killedPlayerId) {
                    doctorResults[docId].successful = true;
                }
            }
            killedPlayerId = null; // No one died
        } else {
            killedPlayerId = null; // No one died
        }

        this.startDayPhase(killedPlayer);
        return { killedPlayerId, seerResults, doctorResults };
    }

    startDayPhase(killedPlayer) {
        this.state = 'Day Phase';
        this.votes = {};
        this.nightActions = {};

        // Check win condition before daytime really starts
        if (this.checkWinCondition()) return;

        // In a real game, Day Phase allows discussion. 
        // After some time, it transitions to Voting.
        // We'll let the server trigger startVotingPhase based on a timer.
    }

    startVotingPhase() {
        this.state = 'Voting';

        // Bots vote randomly
        this.getAlivePlayers().filter(p => p.isBot).forEach(bot => {
            const vote = BotAI.getDayVote(bot, this.getAlivePlayers());
            if (vote) {
                this.registerVote(bot.id, vote);
            }
        });
    }

    registerVote(voterId, targetId) {
        if (this.state !== 'Voting') return false;
        // If this is a runoff, only allow votes for tied candidates
        if (this.runoffCandidates && !this.runoffCandidates.includes(targetId)) return false;
        this.votes[voterId] = targetId;
        return true;
    }

    resolveVoting() {
        const tally = {};
        for (const [voterId, targetId] of Object.entries(this.votes)) {
            tally[targetId] = (tally[targetId] || 0) + 1;
        }

        // Find the max votes
        let maxVotes = 0;
        for (const votes of Object.values(tally)) {
            if (votes > maxVotes) maxVotes = votes;
        }

        // Find all candidates with the max votes
        const topCandidates = Object.entries(tally)
            .filter(([, votes]) => votes === maxVotes)
            .map(([targetId]) => targetId);

        const savedVotes = { ...this.votes };

        // If there's a tie, return it for a runoff
        if (topCandidates.length > 1) {
            return {
                lynchId: null,
                lynchedPlayerRole: null,
                votes: savedVotes,
                tie: true,
                tiedCandidates: topCandidates
            };
        }

        // Clear winner
        const lynchId = topCandidates[0] || null;
        if (lynchId) {
            const lynchedPlayer = this.getPlayerById(lynchId);
            if (lynchedPlayer) {
                lynchedPlayer.isAlive = false;
            }
        }

        const result = {
            lynchId,
            lynchedPlayerRole: lynchId ? this.getPlayerById(lynchId).role : null,
            votes: savedVotes,
            tie: false,
            tiedCandidates: null
        };

        this.checkWinCondition();
        return result;
    }

    startRunoffVoting(tiedCandidateIds) {
        this.state = 'Voting';
        this.votes = {};
        this.runoffCandidates = tiedCandidateIds;

        // Bots vote among the tied candidates only
        this.getAlivePlayers().filter(p => p.isBot).forEach(bot => {
            const vote = BotAI.getDayVote(bot, this.getAlivePlayers(), tiedCandidateIds);
            if (vote) {
                this.registerVote(bot.id, vote);
            }
        });
    }

    checkWinCondition() {
        const alive = this.getAlivePlayers();
        const wwCount = alive.filter(p => p.role === Roles.WEREWOLF).length;
        const goodCount = alive.length - wwCount;

        if (wwCount === 0) {
            this.state = 'Game Over';
            this.winner = 'Villagers';
            return true;
        } else if (wwCount >= goodCount) {
            this.state = 'Game Over';
            this.winner = 'Werewolves';
            return true;
        }
        return false;
    }

    getGameStateForClient(playerId) {
        // Strip sensitive info (like other players' roles unless game over or seer)
        const player = this.getPlayerById(playerId);

        return {
            state: this.state,
            dayCount: this.dayCount,
            players: this.players.map(p => ({
                id: p.id,
                name: p.name,
                isAlive: p.isAlive,
                isBot: p.isBot,
                role: (this.state === 'Game Over' || p.id === playerId || !p.isAlive || (player && player.role === Roles.WEREWOLF && p.role === Roles.WEREWOLF)) ? p.role : null
            })),
            myRole: player ? player.role : null,
            myAction: (this.state === 'Night Phase') ? this.nightActions[playerId] : (this.state === 'Voting' ? this.votes[playerId] : null),
            winner: this.winner,
            phaseEndTime: this.phaseEndTime,
            runoffCandidates: this.runoffCandidates,
            werewolfActions: (player && player.role === Roles.WEREWOLF) ?
                Object.fromEntries(Object.entries(this.nightActions).filter(([voterId]) => {
                    const voter = this.getPlayerById(voterId);
                    return voter && voter.role === Roles.WEREWOLF;
                })) : null
        };
    }
}

module.exports = GameManager;
