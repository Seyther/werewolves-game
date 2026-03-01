const BOT_NAMES = [
    "Arthur", "Barnaby", "Cassandra", "Dorothy", "Edmund", "Florence", "Gilbert", "Harriet",
    "Isaac", "Josephine", "Kenneth", "Lucille", "Mortimer", "Nellie", "Oswald", "Prudence",
    "Quentin", "Rosemary", "Sebastian", "Tabitha", "Ulysses", "Victoria", "Wilfred", "Xenia",
    "Yolanda", "Zachary", "Abigail", "Bertram", "Clement", "Deborah", "Ernest", "Gertrude",
    "Humphrey", "Isadora", "Jasper", "Kitty", "Leopold", "Maude", "Nicholas", "Olive",
    "Percival", "Queenie", "Reginald", "Sybil", "Theodore", "Ursula", "Victor", "Winifred",
    "Alaric", "Beatrix", "Caspian", "Daphne", "Eldridge", "Fenella", "Gideon", "Hester",
    "Ingrid", "Julian", "Lavinia", "Magnus"
];

class NameGenerator {
    static generateName(existingNames = []) {
        const availableNames = BOT_NAMES.filter(name => !existingNames.includes(name));

        // If we ran out of names (unlikely with MAX_PLAYERS=12), just append a number
        if (availableNames.length === 0) {
            return `Villager ${existingNames.length + 1}`;
        }

        const randomIndex = Math.floor(Math.random() * availableNames.length);
        return availableNames[randomIndex];
    }
}

module.exports = NameGenerator;
