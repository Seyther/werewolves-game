const Roles = {
    WEREWOLF: 'Werewolf',
    VILLAGER: 'Villager',
    SEER: 'Seer',
    DOCTOR: 'Doctor'
};

const Alignments = {
    GOOD: 'Good',
    EVIL: 'Evil'
};

const RoleDetails = {
    [Roles.WEREWOLF]: {
        name: Roles.WEREWOLF,
        alignment: Alignments.EVIL,
        description: 'Wake up at night and choose a player to kill.',
        order: 1 // execution order at night
    },
    [Roles.SEER]: {
        name: Roles.SEER,
        alignment: Alignments.GOOD,
        description: 'Wake up at night and choose a player to see their alignment.',
        order: 2
    },
    [Roles.DOCTOR]: {
        name: Roles.DOCTOR,
        alignment: Alignments.GOOD,
        description: 'Wake up at night and choose a player to protect from being killed.',
        order: 3
    },
    [Roles.VILLAGER]: {
        name: Roles.VILLAGER,
        alignment: Alignments.GOOD,
        description: 'Try to find the werewolves during the day and vote them out.',
        order: 0 // no night action
    }
};

module.exports = { Roles, Alignments, RoleDetails };
