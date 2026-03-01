const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const GameManager = require('./game/game-manager');
const NameGenerator = require('./game/name-generator');
const { Roles } = require('./game/roles');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, '../public')));

const game = new GameManager();

io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // Send initial state to the newly connected client
    socket.emit('gameStateUpdate', game.getGameStateForClient(socket.id));

    socket.on('joinGame', (playerName) => {
        const success = game.addPlayer(socket.id, playerName);
        if (success) {
            io.emit('gameStateUpdate', game.getGameStateForClient(null)); // broadcast to update lobby
        } else {
            socket.emit('error', 'Cannot join game right now.');
        }
    });

    socket.on('addBot', () => {
        const botId = `bot_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const botName = NameGenerator.generateName(game.players.map(p => p.name));
        const success = game.addPlayer(botId, botName, true);
        if (success) {
            io.emit('gameStateUpdate', game.getGameStateForClient(null));
        }
    });

    socket.on('fillBots', () => {
        let added = false;
        while (game.players.length < game.MAX_PLAYERS) {
            const botId = `bot_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
            const botName = NameGenerator.generateName(game.players.map(p => p.name));
            if (game.addPlayer(botId, botName, true)) {
                added = true;
            } else {
                break;
            }
        }
        if (added) {
            io.emit('gameStateUpdate', game.getGameStateForClient(null));
        }
    });

    socket.on('removeBot', (botId) => {
        if (game.state === 'Lobby') {
            const player = game.getPlayerById(botId);
            if (player && player.isBot) {
                game.removePlayer(botId);
                io.emit('gameStateUpdate', game.getGameStateForClient(null));
            }
        }
    });

    socket.on('startGame', () => {
        if (game.startGame()) {
            game.phaseEndTime = Date.now() + 5000;
            broadcastState();

            // Set night timer
            setTimeout(() => {
                game.startNightPhase();
                game.phaseEndTime = Date.now() + 30000;
                broadcastState(); // Update that night has started

                // Trigger bot actions after a delay (between 5 and 15 seconds)
                const botDelay = 5000 + Math.random() * 10000;
                setTimeout(() => {
                    game.triggerBotNightActions();
                    broadcastState();
                }, botDelay);

                // Set sunrise timer
                setTimeout(() => {
                    handleSunrise();
                }, 30000); // 30 seconds for night actions
            }, 5000); // 5 seconds showing roles before night
        }
    });

    socket.on('nightAction', (targetId) => {
        if (game.registerNightAction(socket.id, targetId)) {
            broadcastState();
        }
    });

    socket.on('vote', (targetId) => {
        if (game.registerVote(socket.id, targetId)) {
            broadcastState();
        }
    });

    socket.on('chatMessage', (message) => {
        const player = game.getPlayerById(socket.id);
        // Only allow chat if alive and in Day Phase or Voting
        if (player && player.isAlive) {
            const isDayOrVoting = game.state === 'Day Phase' || game.state === 'Voting';
            const isNight = game.state === 'Night Phase';
            const isWWNight = isNight && player.role === Roles.WEREWOLF;
            const isWhisper = message.startsWith('/w ');

            if (isDayOrVoting || isWWNight || (isNight && isWhisper)) {
                if (isWhisper) {
                    const colonIndex = message.indexOf(':');
                    if (colonIndex !== -1) {
                        const targetName = message.slice(3, colonIndex).trim();
                        const whisperMsg = message.slice(colonIndex + 1).trim();

                        const targetPlayer = game.players.find(p =>
                            p.isAlive && p.name.toLowerCase() === targetName.toLowerCase()
                        );

                        if (targetPlayer && targetPlayer.id !== socket.id && whisperMsg) {
                            const privateMsgPayload = {
                                sender: player.name,
                                message: whisperMsg,
                                whisper: true
                            };
                            const recipientSocket = io.sockets.sockets.get(targetPlayer.id);
                            if (recipientSocket) {
                                recipientSocket.emit('whisperMessage', { ...privateMsgPayload, direction: 'received' });
                            }
                            socket.emit('whisperMessage', { ...privateMsgPayload, recipient: targetPlayer.name, direction: 'sent' });
                        } else {
                            let error = "Please provide a message.";
                            if (!targetPlayer) error = `Player "${targetName}" not found.`;
                            else if (targetPlayer.id === socket.id) error = 'You cannot whisper to yourself.';
                            else if (!whisperMsg) error = `Please type a message after the colon.`;

                            socket.emit('whisperError', error);
                        }
                        return;
                    }
                }

                if (isWWNight) {
                    // Send only to werewolves
                    const payload = {
                        sender: player.name,
                        message: message,
                        werewolfOnly: true
                    };
                    game.players.forEach(p => {
                        if (p.role === Roles.WEREWOLF) {
                            const wwSocket = io.sockets.sockets.get(p.id);
                            if (wwSocket) wwSocket.emit('chatMessage', payload);
                        }
                    });
                } else {
                    io.emit('chatMessage', {
                        sender: player.name,
                        message: message
                    });
                }
            }
        }
    });

    socket.on('playAgain', () => {
        if (game.state === 'Game Over') {
            game.resetToLobby();
            io.emit('gameStateUpdate', game.getGameStateForClient(null));
        }
    });

    socket.on('disconnect', () => {
        console.log(`User disconnected: ${socket.id}`);
        // Optionally handle removing player if they disconnect during lobby
        if (game.state === 'Lobby') {
            game.removePlayer(socket.id);
            io.emit('gameStateUpdate', game.getGameStateForClient(null));
        } else {
            // In a real game, handles disconnects during active game securely (e.g. mark offline)
        }
    });

    function broadcastState() {
        // We have to send personalized state to each client because of hidden roles
        const connectedSockets = io.sockets.sockets;
        connectedSockets.forEach((clientSocket, clientId) => {
            clientSocket.emit('gameStateUpdate', game.getGameStateForClient(clientId));
        });
    }

    function handleSunrise() {
        if (game.state !== 'Night Phase') return;

        const { killedPlayerId, seerResults, doctorResults } = game.resolveNight();
        io.emit('nightResult', { killedPlayerId });

        // Send seer results only to the specific seers
        if (seerResults) {
            const connectedSockets = io.sockets.sockets;
            connectedSockets.forEach((clientSocket, clientId) => {
                if (seerResults[clientId]) {
                    clientSocket.emit('seerResult', seerResults[clientId]);
                }
            });
        }

        // Send doctor results only on a successful save
        if (doctorResults) {
            for (const [docId, result] of Object.entries(doctorResults)) {
                if (!result.successful) continue;

                // Notify the doctor
                const docSocket = io.sockets.sockets.get(docId);
                if (docSocket) {
                    docSocket.emit('doctorResult', result);
                }

                // Notify the saved player
                const savedSocket = io.sockets.sockets.get(result.protectedPlayerId);
                if (savedSocket && result.protectedPlayerId !== docId) {
                    savedSocket.emit('savedResult', {});
                }
            }
        }

        game.phaseEndTime = Date.now() + 30000;
        broadcastState(); // State is now 'Day Phase'

        // Wait to show the result, then start voting
        setTimeout(() => {
            if (game.state === 'Game Over') {
                game.phaseEndTime = null;
                broadcastState();
                return;
            }

            game.startVotingPhase();
            game.phaseEndTime = Date.now() + 30000;
            broadcastState();

            // Voting timer
            setTimeout(() => {
                handleSunset();
            }, 30000); // 30 seconds to vote
        }, 30000); // 30 sec to deliberate/read results
    }

    function handleSunset() {
        if (game.state !== 'Voting') return;

        const result = game.resolveVoting();
        io.emit('voteResult', result);

        // Handle tie: start a runoff vote
        if (result.tie && result.tiedCandidates) {
            // Notify clients about the tie and runoff
            const tiedNames = result.tiedCandidates.map(id => {
                const p = game.getPlayerById(id);
                return p ? p.name : id;
            });
            io.emit('runoffNotice', { tiedCandidates: result.tiedCandidates, tiedNames });

            // Start runoff after a brief pause
            setTimeout(() => {
                game.startRunoffVoting(result.tiedCandidates);
                game.phaseEndTime = Date.now() + 30000;
                broadcastState();

                // Runoff timer
                setTimeout(() => {
                    if (game.state !== 'Voting') return;
                    const runoffResult = game.resolveVoting();
                    // Clear runoff candidates
                    game.runoffCandidates = null;
                    io.emit('voteResult', runoffResult);

                    if (game.state === 'Game Over') {
                        game.phaseEndTime = null;
                        broadcastState();
                        return;
                    }

                    // If still a tie after runoff, nobody is lynched - proceed to night
                    transitionToNight();
                }, 30000);
            }, 3000);
            return;
        }

        if (game.state === 'Game Over') {
            game.phaseEndTime = null;
            broadcastState();
            return;
        }

        // Clear runoff candidates if set
        game.runoffCandidates = null;
        transitionToNight();
    }

    function transitionToNight() {
        game.phaseEndTime = Date.now() + 5000;
        broadcastState();

        setTimeout(() => {
            game.startNightPhase();
            game.phaseEndTime = Date.now() + 30000;
            broadcastState();

            // Trigger bot actions after a delay (between 5 and 15 seconds)
            const botDelay = 5000 + Math.random() * 10000;
            setTimeout(() => {
                game.triggerBotNightActions();
                broadcastState();
            }, botDelay);

            setTimeout(() => {
                handleSunrise();
            }, 30000); // 30s night actions
        }, 5000);
    }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
