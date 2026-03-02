const socket = io();

// UI Elements
const screenLobby = document.getElementById('screen-lobby');
const screenRoleReveal = document.getElementById('screen-role-reveal');
const screenGame = document.getElementById('screen-game');
const screenGameOver = document.getElementById('screen-game-over');

const gameStatusBadge = document.getElementById('game-status');
const timerBadge = document.getElementById('phase-timer');
const dayBadge = document.getElementById('day-counter');

// Lobby Elements
const playerNameInput = document.getElementById('player-name-input');
const joinBtn = document.getElementById('join-btn');
const lobbyControls = document.getElementById('lobby-controls');
const fillBotsBtn = document.getElementById('fill-bots-btn');
const startGameBtn = document.getElementById('startGameBtn'); // oops id is start-game-btn in html
const actualStartGameBtn = document.getElementById('start-game-btn');
const playAgainBtn = document.getElementById('play-again-btn');
const playerList = document.getElementById('lobby-player-list');
const playerCountSpan = document.getElementById('player-count');

// Role Reveal Elements
const myRoleIcon = document.getElementById('my-role-icon');
const myRoleName = document.getElementById('my-role-name');
const myRoleDesc = document.getElementById('my-role-desc');

// Game Elements
const playerGrid = document.getElementById('game-player-grid');
const actionPrompt = document.getElementById('action-prompt');
const actionInstructions = document.getElementById('action-instructions');
const actionContent = document.getElementById('action-content');
const gameLogs = document.getElementById('game-logs');

// Chat Elements
const chatContainer = document.getElementById('chat-container');
const chatInput = document.getElementById('chat-input');
const chatSendBtn = document.getElementById('chat-send-btn');

// Game State
let currentState = 'Lobby';
let myId = null;
let myRole = null;
let selectedTargetId = null;
let globalPlayers = [];
let globalRunoffCandidates = null;
let globalWerewolfActions = null;
let timerInterval = null;

socket.on('connect', () => {
    myId = socket.id;
});

// Event Listeners
joinBtn.addEventListener('click', () => {
    const name = playerNameInput.value.trim();
    if (name) {
        socket.emit('joinGame', name);
        joinBtn.disabled = true;
        playerNameInput.disabled = true;
    }
});

fillBotsBtn.addEventListener('click', () => {
    socket.emit('fillBots');
});

actualStartGameBtn.addEventListener('click', () => {
    socket.emit('startGame');
});

playAgainBtn.addEventListener('click', () => {
    socket.emit('playAgain');
});

chatSendBtn.addEventListener('click', sendChatMessage);
chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendChatMessage();
});

function sendChatMessage() {
    const msg = chatInput.value.trim();
    if (msg) {
        socket.emit('chatMessage', msg);
        chatInput.value = '';
    }
}

// Socket Events
socket.on('gameStateUpdate', (state) => {
    updateUI(state);
});

socket.on('error', (msg) => {
    alert(msg);
    joinBtn.disabled = false;
    playerNameInput.disabled = false;
});

socket.on('nightResult', (result) => {
    if (result.killedPlayerId) {
        addLog(`The village wakes up to find someone was killed in the night.`, true);
    } else {
        addLog(`The village wakes up. It was a peaceful night.`, false);
    }
});

socket.on('voteResult', (result) => {
    // Show vote breakdown grouped by target
    if (Object.keys(result.votes).length > 0) {
        addLog(`--- Vote Tally ---`, false);

        // Group votes: { targetId: [voter1, voter2] }
        const tally = {};
        for (const [voterId, targetId] of Object.entries(result.votes)) {
            if (!tally[targetId]) tally[targetId] = [];
            const voter = globalPlayers.find(p => p.id === voterId);
            if (voter) tally[targetId].push(voter.name);
        }

        for (const [targetId, voters] of Object.entries(tally)) {
            const target = globalPlayers.find(p => p.id === targetId);
            if (target) {
                addLog(`- ${target.name} (${voters.length}): ${voters.join(', ')}`, false);
            }
        }
    }

    if (result.lynchId) {
        const roleReveal = result.lynchedPlayerRole ? ` They were a ${result.lynchedPlayerRole}.` : '';
        addLog(`The village has voted to lynch a player.${roleReveal}`, true);
    } else {
        addLog(`The village could not agree on who to lynch.`, false);
    }
});

socket.on('seerResult', (result) => {
    const target = globalPlayers.find(p => p.id === result.targetId);
    if (target) {
        addLog(`🔍 [Private] Your investigation reveals that ${target.name} is a ${result.role}.`, true);
    }
});

socket.on('doctorResult', (result) => {
    const target = globalPlayers.find(p => p.id === result.protectedPlayerId);
    const name = target ? target.name : 'someone';
    addLog(`🛡️ [Private] Your protection worked! ${name} was attacked by the Werewolves but you saved them!`, 'success');
});

socket.on('savedResult', () => {
    addLog(`🛡️ [Private] You were attacked by the Werewolves tonight, but the Doctor saved you!`, 'success');
});

socket.on('runoffNotice', (data) => {
    addLog(`--- TIE DETECTED! Runoff vote between: ${data.tiedNames.join(', ')} ---`, true);
});

socket.on('chatMessage', (data) => {
    const p = document.createElement('p');
    p.className = 'log-entry chat' + (data.werewolfOnly ? ' ww-chat' : '');
    const prefix = data.werewolfOnly ? '<span class="ww-prefix">[WW Chat]</span> ' : '';
    p.innerHTML = `${prefix}<strong>${data.sender}:</strong> ${escapeHTML(data.message)}`;
    gameLogs.prepend(p);
});

socket.on('whisperMessage', (data) => {
    const p = document.createElement('p');
    p.className = 'log-entry whisper';
    if (data.direction === 'sent') {
        p.innerHTML = `🤫 <em>You → ${data.recipient}:</em> ${escapeHTML(data.message)}`;
    } else {
        p.innerHTML = `🤫 <em>${data.sender} → You:</em> ${escapeHTML(data.message)}`;
    }
    gameLogs.prepend(p);
});

socket.on('whisperError', (msg) => {
    addLog(`⚠️ Whisper failed: ${msg}`, true);
});

socket.on('chatError', (msg) => {
    addLog(`⚠️ ${msg}`, true);
});

// Utility to prevent basic XSS in chat
function escapeHTML(str) {
    return str.replace(/[&<>'"]/g,
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

function updateUI(state) {
    if (timerInterval) clearInterval(timerInterval);

    currentState = state.state;
    myRole = state.myRole;
    globalPlayers = state.players;
    globalRunoffCandidates = state.runoffCandidates || null;
    globalWerewolfActions = state.werewolfActions || null;

    // Persist selection if server has it
    if (state.myAction) {
        selectedTargetId = state.myAction;
    }

    // Update Badges
    gameStatusBadge.textContent = state.state;
    if (state.dayCount > 0) {
        dayBadge.classList.remove('hidden');
        const phasePrefix = state.state === 'Night Phase' ? 'Night' : 'Day';
        dayBadge.textContent = `${phasePrefix} ${state.dayCount}`;
    }

    function updateTimerDisplay(endTime) {
        const now = Date.now();
        const diff = endTime - now;

        if (diff <= 0) {
            timerBadge.textContent = "00:00";
            timerBadge.classList.remove('danger');
            clearInterval(timerInterval);
            return;
        }

        const secondsLeft = Math.ceil(diff / 1000);
        const mins = Math.floor(secondsLeft / 60);
        const secs = secondsLeft % 60;
        timerBadge.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

        if (secondsLeft <= 5) {
            timerBadge.classList.add('danger');
        } else {
            timerBadge.classList.remove('danger');
        }
    }

    if (state.phaseEndTime) {
        timerBadge.classList.remove('hidden');
        updateTimerDisplay(state.phaseEndTime);
        timerInterval = setInterval(() => {
            updateTimerDisplay(state.phaseEndTime);
        }, 1000);
    } else {
        timerBadge.classList.add('hidden');
    }

    // Hide all screens first
    [screenLobby, screenRoleReveal, screenGame, screenGameOver].forEach(s => s.classList.remove('active'));
    setTimeout(() => {
        [screenLobby, screenRoleReveal, screenGame, screenGameOver].forEach(s => {
            if (!s.classList.contains('active')) s.classList.add('hidden');
        });
    }, 400); // Wait for transition

    // Theme logic
    if (state.state === 'Night Phase') {
        document.body.classList.remove('theme-day');
    } else if (state.state === 'Day Phase' || state.state === 'Voting') {
        document.body.classList.add('theme-day');
    }

    // Show appropriate screen
    switch (state.state) {
        case 'Lobby':
            showScreen(screenLobby);
            updateLobby(state.players);
            break;
        case 'Roles Distributed':
            showScreen(screenRoleReveal);
            updateRoleReveal();
            break;
        case 'Night Phase':
        case 'Day Phase':
        case 'Voting':
            showScreen(screenGame);
            updateGameGrid(state);
            updateActionPanel(state);
            break;
        case 'Game Over':
            showScreen(screenGameOver);
            updateGameOver(state);
            break;
    }
}

function showScreen(screen) {
    if (screen === screenLobby) {
        // Reset local game state when returning to lobby
        gameLogs.innerHTML = '';
        selectedTargetId = null;
    }
    screen.classList.remove('hidden');
    // slight delay to allow display:block to apply before opacity transition
    setTimeout(() => screen.classList.add('active'), 50);
}

function updateLobby(players) {
    playerCountSpan.textContent = players.length;

    playerList.innerHTML = '';

    let isMeInLobby = false;

    players.forEach(p => {
        const li = document.createElement('li');
        li.textContent = p.name;
        if (p.id === myId) {
            li.innerHTML += ` <strong>(You)</strong>`;
            isMeInLobby = true;
        }
        if (p.isBot) {
            li.innerHTML += ` <span class="bot">[BOT]</span>`;
            li.classList.add('bot-item');
            li.title = 'Click to remove bot';
            li.addEventListener('click', () => {
                socket.emit('removeBot', p.id);
            });
        }
        playerList.appendChild(li);
    });

    if (isMeInLobby) {
        document.querySelector('.welcome-box').style.display = 'none';
        lobbyControls.classList.remove('hidden');

        // Only allow start if > 4 players (for testing you can bypass this, but logic says 5)
        actualStartGameBtn.disabled = players.length < 5;
    }
}

function updateRoleReveal() {
    myRoleName.textContent = myRole;

    let icon = '❓';
    let desc = '';

    if (myRole === 'Werewolf') { icon = '🐺'; desc = 'Eliminate the villagers at night.'; }
    else if (myRole === 'Villager') { icon = '👨‍🌾'; desc = 'Find the werewolves during the day.'; }
    else if (myRole === 'Seer') { icon = '👁️'; desc = 'Investigate someone\'s alignment at night.'; }
    else if (myRole === 'Doctor') { icon = '🏥'; desc = 'Protect someone from elimination at night.'; }

    myRoleIcon.textContent = icon;
    myRoleDesc.textContent = desc;
}

function updateGameGrid(state) {
    // Clear grid
    playerGrid.innerHTML = '';

    state.players.forEach(p => {
        const card = document.createElement('div');
        card.className = `player-card ${p.isAlive ? '' : 'dead'}`;
        card.dataset.id = p.id;

        if (p.id === selectedTargetId && p.isAlive && currentState !== 'Day Phase') {
            card.classList.add('selected');
        }
        if (p.id === state.myAction && p.isAlive) {
            card.classList.add('confirmed-target');
        }

        let symbol = '👤';
        if (!p.isAlive) symbol = '💀';
        else if (p.id === myId) {
            if (myRole === 'Werewolf') symbol = '🐺';
            else if (myRole === 'Seer') symbol = '👁️';
            else if (myRole === 'Doctor') symbol = '🏥';
            else symbol = '👨‍🌾';
        } else if (myRole === 'Werewolf' && p.role === 'Werewolf') {
            symbol = '🐺'; // Werewolves see each other
        }

        let teammateTargetedCount = 0;
        if (globalWerewolfActions) {
            teammateTargetedCount = Object.values(globalWerewolfActions).filter(id => id === p.id).length;
        }

        card.innerHTML = `
            <div class="player-avatar">${symbol}</div>
            <div class="player-name">${p.name}</div>
            ${p.id === myId ? '<div class="player-role-label">You</div>' : ''}
            ${(!p.isAlive && p.role) || (p.isAlive && p.id !== myId && myRole === 'Werewolf' && p.role === 'Werewolf') ? `<div class="player-role-label">${p.role}</div>` : ''}
            ${teammateTargetedCount > 0 ? `<div class="teammate-target-badge" title="${teammateTargetedCount} werewolf teammate(s) targeting this player">🥩</div>` : ''}
            ${p.isAlive && p.id !== myId ? `<div class="whisper-shortcut" title="Whisper to ${p.name}">💬</div>` : ''}
        `;

        // Handle whisper shortcut
        const whisperBtn = card.querySelector('.whisper-shortcut');
        if (whisperBtn) {
            whisperBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // Don't trigger card selection/voting
                chatInput.value = `/w ${p.name}: `;
                chatInput.focus();
                // If on mobile, scroll to chat
                if (window.innerWidth <= 768) {
                    chatContainer.scrollIntoView({ behavior: 'smooth' });
                }
            });
        }

        // Only allow selecting a player if I am alive and can actually act
        const me = getMe(globalPlayers);
        if (p.isAlive && p.id !== myId && me && me.isAlive) {
            let canAct = false;
            let actionText = '';
            let actionEvent = '';

            if (currentState === 'Voting') {
                // During runoff, only allow voting for tied candidates
                const runoff = globalRunoffCandidates;
                if (runoff && !runoff.includes(p.id)) {
                    // This player is NOT a runoff candidate, skip
                } else {
                    canAct = true;
                    actionText = runoff ? 'Runoff Vote' : 'Vote to Lynch';
                    actionEvent = 'vote';
                }
            } else if (currentState === 'Night Phase') {
                if (myRole === 'Werewolf') { canAct = true; actionText = 'Confirm Kill'; actionEvent = 'nightAction'; }
                else if (myRole === 'Doctor') { canAct = true; actionText = 'Protect'; actionEvent = 'nightAction'; }
                else if (myRole === 'Seer') { canAct = true; actionText = 'Investigate'; actionEvent = 'nightAction'; }
            }

            if (canAct) {
                card.addEventListener('click', () => {
                    document.querySelectorAll('.player-card').forEach(c => c.classList.remove('selected'));
                    card.classList.add('selected');
                    selectedTargetId = p.id;
                    // Trigger re-render of button
                    updateActionPanel(state);
                });
            }
        }

        playerGrid.appendChild(card);
    });
}

function updateActionPanel(state) {
    const existingBtn = document.getElementById('submit-action-btn');
    if (existingBtn) existingBtn.remove();

    // Manage Chat visibility
    const me = getMe(state.players);
    const canChat = (state.state === 'Day Phase' || state.state === 'Voting' || state.state === 'Night Phase') && me?.isAlive;
    if (canChat) {
        chatContainer.classList.remove('hidden');
    } else {
        chatContainer.classList.add('hidden');
    }

    if (state.state === 'Day Phase') {
        actionPrompt.textContent = "Daytime Discussion";
        actionInstructions.textContent = "The village is awake. Discuss who you think the Werewolf might be. Voting will commence shortly.";
        selectedTargetId = null;
    }
    else if (state.state === 'Voting') {
        actionPrompt.textContent = "Voting Phase";
        actionInstructions.textContent = "Click a player to vote for them to be lynched.";
        if (globalRunoffCandidates) {
            const names = globalRunoffCandidates.map(id => {
                const p = globalPlayers.find(pp => pp.id === id);
                return p ? p.name : id;
            });
            actionPrompt.textContent = "Runoff Vote";
            actionInstructions.textContent = `It's a tie! Click to vote between: ${names.join(', ')}`;
        }
        if (!getMe(state.players)?.isAlive) actionInstructions.textContent = "You are a ghost. You cannot vote.";
    }
    else if (state.state === 'Night Phase') {
        const me = getMe(state.players);
        if (!me?.isAlive) {
            actionPrompt.textContent = "Night Time";
            actionInstructions.textContent = "The village sleeps. As a ghost, you can only watch.";
            return;
        }

        actionPrompt.textContent = "Your Night Action";

        if (myRole === 'Werewolf') {
            actionInstructions.textContent = "Choose a victim to devour. Click a player card.";
        } else if (myRole === 'Doctor') {
            actionInstructions.textContent = "Choose a player to protect. Click a player card.";
        } else if (myRole === 'Seer') {
            actionInstructions.textContent = "Choose a player to investigate. Click a player card.";
        } else {
            actionInstructions.textContent = "The village is sleeping. You have no night action.";
            selectedTargetId = null; // Villagers don't act
        }
    }

    // Always try to render action button if a selection exists
    const meAgain = getMe(state.players);
    if (selectedTargetId && meAgain?.isAlive) {
        let actionText = '';
        let actionEvent = '';

        if (state.state === 'Voting') {
            actionText = state.runoffCandidates ? 'Runoff Vote' : 'Vote to Lynch';
            actionEvent = 'vote';
        } else if (state.state === 'Night Phase') {
            if (myRole === 'Werewolf') { actionText = 'Confirm Kill'; actionEvent = 'nightAction'; }
            else if (myRole === 'Doctor') { actionText = 'Protect'; actionEvent = 'nightAction'; }
            else if (myRole === 'Seer') { actionText = 'Investigate'; actionEvent = 'nightAction'; }
        }

        if (actionText) {
            renderActionButton(actionText, actionEvent, state.myAction);
        }
    }
}

function renderActionButton(text, eventName, confirmedId = null) {
    const existingBtn = document.getElementById('submit-action-btn');
    if (existingBtn) existingBtn.remove();

    // Safety check: if there's no text, don't render a phantom button
    if (!text || !eventName) return;

    const btn = document.createElement('button');
    btn.id = 'submit-action-btn';
    btn.className = 'target-select-btn';
    btn.textContent = text;
    btn.disabled = !selectedTargetId || (confirmedId === selectedTargetId);

    if (confirmedId && selectedTargetId && confirmedId !== selectedTargetId) {
        btn.textContent = text.replace('Confirm', 'Update'); // "Update Kill" instead of "Confirm Kill"
    }

    if (confirmedId === selectedTargetId && selectedTargetId !== null) {
        btn.textContent = "Confirmed";
        btn.classList.add('confirmed');
    }

    btn.addEventListener('click', () => {
        if (!selectedTargetId) return;

        socket.emit(eventName, selectedTargetId);
        btn.disabled = true;
        btn.textContent = "Confirmed";
        btn.classList.add('confirmed');

        // Visual feedback
        const targetCard = document.querySelector(`.player-card[data-id="${selectedTargetId}"]`);
        if (targetCard) targetCard.style.boxShadow = '0 0 10px #10b981';
    });

    actionContent.appendChild(btn);
}

function getMe(players) {
    return players.find(p => p.id === myId);
}

function addLog(message, importance = false) {
    const p = document.createElement('p');
    let cls = '';
    if (importance === true || importance === 'important') cls = 'important';
    else if (importance === 'success') cls = 'success';
    p.className = `log-entry ${cls}`;
    p.textContent = message;
    gameLogs.prepend(p);
}

function updateGameOver(state) {
    const winnerText = document.getElementById('winner-text');
    if (state.winner === 'Villagers') {
        winnerText.textContent = "Villagers Win!";
        winnerText.style.color = 'var(--accent-success)';
    } else {
        winnerText.textContent = "Werewolves Win!";
        winnerText.style.color = 'var(--accent-danger)';
    }

    const rolesList = document.getElementById('final-roles-list');
    rolesList.innerHTML = '';
    state.players.forEach(p => {
        const span = document.createElement('span');
        span.className = 'final-role-badge';
        span.innerHTML = `<strong>${p.name}</strong>: ${p.role}`;
        rolesList.appendChild(span);
    });
}
