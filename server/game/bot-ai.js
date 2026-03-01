const { Roles } = require('./roles');

class BotAI {
    static getNightAction(botPlayer, alivePlayers) {
        let validTargets = alivePlayers.filter(p => p.id !== botPlayer.id);

        if (botPlayer.role === Roles.WEREWOLF) {
            validTargets = alivePlayers.filter(p => p.role !== Roles.WEREWOLF && p.isAlive);
        } else if (botPlayer.role === Roles.DOCTOR) {
            // Doctor can protect anyone, including self, but let's make them protect random alive player
            validTargets = alivePlayers.filter(p => p.isAlive);
        } else if (botPlayer.role === Roles.SEER) {
            // Seer investigates someone they haven't seen yet, ideally
            validTargets = alivePlayers.filter(p => p.id !== botPlayer.id && p.isAlive);
        }

        if (validTargets.length === 0) return null;

        const target = validTargets[Math.floor(Math.random() * validTargets.length)];
        return target.id;
    }

    static getDayVote(botPlayer, alivePlayers, restrictedCandidates = null) {
        let validTargets = alivePlayers.filter(p => p.id !== botPlayer.id && p.isAlive);

        // Werewolves don't vote for each other
        if (botPlayer.role === Roles.WEREWOLF) {
            validTargets = validTargets.filter(p => p.role !== Roles.WEREWOLF);
        }

        // If we have restricted candidates (runoff), only allow voting for those
        if (restrictedCandidates) {
            validTargets = validTargets.filter(p => restrictedCandidates.includes(p.id));
        }

        if (validTargets.length === 0) return null;

        const target = validTargets[Math.floor(Math.random() * validTargets.length)];
        return target.id;
    }
}

module.exports = BotAI;
