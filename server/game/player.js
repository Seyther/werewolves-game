class Player {
    constructor(id, name, isBot = false) {
        this.id = id; // socket id or bot id
        this.name = name;
        this.isBot = isBot;
        this.role = null;
        this.isAlive = true;
    }
}

module.exports = Player;
