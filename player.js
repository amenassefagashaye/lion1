// Player game logic
class PlayerGame {
    constructor() {
        this.playerData = {
            id: null,
            name: '',
            phone: '',
            gameType: '75ball',
            stake: 25,
            balance: 0,
            gamesPlayed: 0,
            gamesWon: 0,
            totalWon: 0,
            isReady: false,
            board: null,
            markedNumbers: new Set(),
            autoMark: true
        };
        
        this.gameState = {
            isActive: false,
            calledNumbers: [],
            currentNumber: null,
            players: [],
            readyCount: 0,
            winner: null,
            prizePool: 0,
            gameType: null,
            stake: null,
            adminActive: false
        };
        
        this.init();
    }
    
    init() {
        // Load saved data
        this.loadPlayerData();
        
        // Setup WebSocket handlers
        this.setupWebSocketHandlers();
        
        // Setup UI event listeners
        this.setupEventListeners();
        
        // Initialize UI
        this.updateUI();
    }
    
    loadPlayerData() {
        const savedData = localStorage.getItem('bingoPlayerData');
        if (savedData) {
            const data = JSON.parse(savedData);
            this.playerData = { ...this.playerData, ...data };
            
            // Populate form fields
            if (document.getElementById('playerName')) {
                document.getElementById('playerName').value = this.playerData.name || '';
            }
            if (document.getElementById('playerPhone')) {
                document.getElementById('playerPhone').value = this.playerData.phone || '';
            }
            if (document.getElementById('playerStake')) {
                document.getElementById('playerStake').value = this.playerData.stake || 25;
            }
            if (document.getElementById('autoMarkToggle')) {
                document.getElementById('autoMarkToggle').checked = this.playerData.autoMark !== false;
            }
        }
    }
    
    savePlayerData() {
        localStorage.setItem('bingoPlayerData', JSON.stringify({
            name: this.playerData.name,
            phone: this.playerData.phone,
            stake: this.playerData.stake,
            balance: this.playerData.balance,
            gamesPlayed: this.playerData.gamesPlayed,
            gamesWon: this.playerData.gamesWon,
            totalWon: this.playerData.totalWon,
            autoMark: this.playerData.autoMark
        }));
    }
    
    setupWebSocketHandlers() {
        const ws = window.bingoWS;
        
        // Player registration response
        ws.on('registered', (data) => {
            this.playerData.id = data.playerId;
            this.playerData.balance = data.balance || 0;
            
            document.getElementById('playerIdDisplay').textContent = 
                `ID: ${data.playerId.substring(0, 8)}...`;
            
            // Update stats
            this.updateStats();
            
            // Move to lobby
            showPage(2);
            this.updateLobbyInfo(data);
        });
        
        // Game state updates
        ws.on('game_state', (data) => {
            this.gameState = { ...this.gameState, ...data };
            this.updateGameStateUI();
        });
        
        // New number called
        ws.on('number_called', (data) => {
            this.gameState.calledNumbers.push(data.number);
            this.gameState.currentNumber = data.number;
            this.updateCalledNumbers();
            
            // Auto-mark if enabled
            if (this.playerData.autoMark && this.playerData.board) {
                this.autoMarkNumber(data.number);
            }
            
            // Play sound
            this.playCallSound();
        });
        
        // Player list update
        ws.on('players_update', (data) => {
            this.gameState.players = data.players;
            this.gameState.readyCount = data.readyCount;
            this.gameState.prizePool = data.prizePool;
            this.updatePlayersList();
        });
        
        // Game started
        ws.on('game_started', (data) => {
            this.gameState.isActive = true;
            this.playerData.board = data.board;
            this.playerData.gameType = data.gameType;
            this.playerData.stake = data.stake;
            
            // Generate game board
            this.generateGameBoard();
            
            // Move to game page
            showPage(3);
            
            // Update game header
            document.getElementById('gameHeader').textContent = 
                `${this.getGameTypeName(data.gameType)} - ውርርድ: ${data.stake} ብር`;
            
            // Show notification
            this.showNotification('ጨዋታ ጀምሯል! ቁጥሮች ይጠራሉ...');
            
            // Update prize display
            this.updatePrizeDisplay();
        });
        
        // Game ended
        ws.on('game_ended', (data) => {
            this.gameState.isActive = false;
            this.playerData.isReady = false;
            
            this.showNotification(`ጨዋታ አልቋል! አሸናፊ: ${data.winnerName || 'ማንም አልሸነፈም'}`);
            
            // Reset for next game
            setTimeout(() => {
                showPage(2);
                this.resetBoard();
            }, 3000);
        });
        
        // Winner announced
        ws.on('winner_announced', (data) => {
            this.gameState.winner = data;
            
            if (data.playerId === this.playerData.id) {
                // I am the winner!
                this.showWinnerPopup(data);
            } else {
                // Someone else won
                this.showNotification(`${data.playerName} ቢንጎ አሸነፈ!`);
            }
        });
        
        // Winner verified
        ws.on('winner_verified', (data) => {
            if (data.playerId === this.playerData.id) {
                // My win was verified
                this.playerData.balance += data.amount;
                this.playerData.gamesWon++;
                this.playerData.totalWon += data.amount;
                
                this.updateStats();
                this.savePlayerData();
                
                document.getElementById('winnerStatus').textContent = 'ተረጋግጧል ✓';
                document.getElementById('winnerStatus').style.color = '#28a745';
                
                // Update prize display
                this.updatePrizeDisplay();
            }
        });
        
        // Winner rejected
        ws.on('winner_rejected', (data) => {
            if (data.playerId === this.playerData.id) {
                document.getElementById('winnerStatus').textContent = 'ውድቅ ተደረገ ✗';
                document.getElementById('winnerStatus').style.color = '#dc3545';
            }
        });
        
        // Chat message
        ws.on('chat_message', (data) => {
            this.addChatMessage(data);
        });
        
        // Admin status
        ws.on('admin_status', (data) => {
            this.gameState.adminActive = data.active;
            
            if (!data.active) {
                this.showNotification('አስተባባሪ አልተገኘም። ይጠብቁ...');
            }
        });
    }
    
    setupEventListeners() {
        // Update potential win when stake changes
        document.getElementById('playerStake')?.addEventListener('change', (e) => {
            this.playerData.stake = parseInt(e.target.value);
            this.updatePotentialWin();
        });
        
        // Update game type
        document.getElementById('gameTypeSelect')?.addEventListener('change', (e) => {
            this.playerData.gameType = e.target.value;
            this.updateStakes();
        });
        
        // Auto-mark toggle
        document.getElementById('autoMarkToggle')?.addEventListener('change', (e) => {
            this.playerData.autoMark = e.target.checked;
            this.savePlayerData();
        });
        
        // Chat input
        document.getElementById('chatInput')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.sendChatMessage();
            }
        });
    }
    
    registerPlayer() {
        const name = document.getElementById('playerName').value.trim();
        const phone = document.getElementById('playerPhone').value.trim();
        const gameType = document.getElementById('gameTypeSelect').value;
        const stake = parseInt(document.getElementById('playerStake').value);
        
        if (!name || !phone) {
            this.showNotification('እባክዎ ስም እና ስልክ ቁጥር ያስገቡ');
            return;
        }
        
        if (phone.length < 10) {
            this.showNotification('ትክክለኛ ስልክ ቁጥር ያስገቡ');
            return;
        }
        
        this.playerData.name = name;
        this.playerData.phone = phone;
        this.playerData.gameType = gameType;
        this.playerData.stake = stake;
        
        // Send registration to server
        window.bingoWS.send({
            type: 'register',
            name: name,
            phone: phone,
            gameType: gameType,
            stake: stake
        });
        
        this.savePlayerData();
    }
    
    readyToPlay() {
        if (!this.playerData.id) {
            this.showNotification('እባክዎ በመጀመሪያ ይመዝገቡ');
            return;
        }
        
        this.playerData.isReady = true;
        
        window.bingoWS.send({
            type: 'player_ready',
            playerId: this.playerData.id
        });
        
        document.getElementById('readyBtn').disabled = true;
        document.getElementById('readyBtn').textContent = 'ዝግጁ...';
    }
    
    claimBingo() {
        if (!this.gameState.isActive) {
            this.showNotification('ጨዋታ አልጀመረም');
            return;
        }
        
        // Check if we have a winning pattern
        const winPattern = this.checkWinningPattern();
        if (!winPattern) {
            this.showNotification('አሸናፊ ንድፍ አልተጠናቀቀም');
            return;
        }
        
        window.bingoWS.send({
            type: 'claim_bingo',
            playerId: this.playerData.id,
            pattern: winPattern,
            markedNumbers: Array.from(this.playerData.markedNumbers)
        });
        
        document.getElementById('bingoBtn').disabled = true;
        this.playBingoSound();
    }
    
    autoMarkNumber(number) {
        if (!this.playerData.board) return;
        
        // Find and mark the number on the board
        const cells = document.querySelectorAll('.board-cell[data-number]');
        cells.forEach(cell => {
            if (parseInt(cell.dataset.number) === number && !cell.classList.contains('marked')) {
                cell.classList.add('marked');
                this.playerData.markedNumbers.add(number);
            }
        });
    }
    
    checkWinningPattern() {
        // Implementation depends on game type
        // This is a simplified version
        const gameType = this.playerData.gameType;
        
        if (gameType === '75ball' || gameType === '50ball') {
            return this.check75BallWin();
        } else if (gameType === '90ball') {
            return this.check90BallWin();
        } else if (gameType === '30ball') {
            return this.check30BallWin();
        }
        
        return null;
    }
    
    check75BallWin() {
        // Check rows
        for (let row = 0; row < 5; row++) {
            let complete = true;
            for (let col = 0; col < 5; col++) {
                if (row === 2 && col === 2) continue; // Center cell
                const cell = document.querySelector(`.board-cell[data-row="${row}"][data-col="${col}"]`);
                if (!cell || !cell.classList.contains('marked')) {
                    complete = false;
                    break;
                }
            }
            if (complete) return 'row';
        }
        
        // Check columns
        for (let col = 0; col < 5; col++) {
            let complete = true;
            for (let row = 0; row < 5; row++) {
                if (row === 2 && col === 2) continue; // Center cell
                const cell = document.querySelector(`.board-cell[data-row="${row}"][data-col="${col}"]`);
                if (!cell || !cell.classList.contains('marked')) {
                    complete = false;
                    break;
                }
            }
            if (complete) return 'column';
        }
        
        // Check diagonal
        let diag1 = true;
        let diag2 = true;
        for (let i = 0; i < 5; i++) {
            if (i === 2) continue; // Center cell
            
            // Diagonal 1
            const cell1 = document.querySelector(`.board-cell[data-row="${i}"][data-col="${i}"]`);
            if (!cell1 || !cell1.classList.contains('marked')) {
                diag1 = false;
            }
            
            // Diagonal 2
            const cell2 = document.querySelector(`.board-cell[data-row="${i}"][data-col="${4 - i}"]`);
            if (!cell2 || !cell2.classList.contains('marked')) {
                diag2 = false;
            }
        }
        
        if (diag1 || diag2) return 'diagonal';
        
        // Check four corners
        const corners = [
            [0, 0], [0, 4], [4, 0], [4, 4]
        ];
        let allCorners = true;
        corners.forEach(([row, col]) => {
            const cell = document.querySelector(`.board-cell[data-row="${row}"][data-col="${col}"]`);
            if (!cell || !cell.classList.contains('marked')) {
                allCorners = false;
            }
        });
        
        if (allCorners) return 'four-corners';
        
        return null;
    }
    
    check90BallWin() {
        // Simplified 90-ball win check
        const markedCount = this.playerData.markedNumbers.size;
        if (markedCount >= 5) return 'one-line';
        if (markedCount >= 10) return 'two-lines';
        if (markedCount >= 15) return 'full-house';
        
        return null;
    }
    
    check30BallWin() {
        // 30-ball is full house only
        if (this.playerData.markedNumbers.size >= 9) {
            return 'full-house';
        }
        return null;
    }
    
    generateGameBoard() {
        // This would generate the board based on server data
        // For now, create a simple placeholder
        const board = document.getElementById('gameBoard');
        board.innerHTML = '<div class="amharic-text" style="color: #ffd700; font-size: 18px;">ጨዋታ ቦርድ በቅርብ ይታያል...</div>';
        
        // In a real implementation, this would create the actual board
        // based on this.playerData.board from the server
    }
    
    updateUI() {
        this.updatePotentialWin();
        this.updateStats();
    }
    
    updatePotentialWin() {
        const stake = this.playerData.stake || 25;
        const potentialWin = Math.floor(90 * stake * 0.8 * 0.97);
        
        const element = document.getElementById('potentialWin');
        if (element) {
            element.value = `${potentialWin.toLocaleString()} ብር`;
        }
    }
    
    updateStakes() {
        const gameType = document.getElementById('gameTypeSelect').value;
        const stakeSelect = document.getElementById('playerStake');
        
        // Set default stakes based on game type
        let defaultStake = 25;
        if (gameType === '90ball' || gameType === '50ball') defaultStake = 50;
        if (gameType === 'pattern') defaultStake = 100;
        if (gameType === 'coverall') defaultStake = 200;
        
        if (stakeSelect) {
            stakeSelect.value = defaultStake;
            this.playerData.stake = defaultStake;
            this.updatePotentialWin();
        }
    }
    
    updateStats() {
        document.getElementById('statName')?.value = this.playerData.name || '-';
        document.getElementById('statGameType')?.value = this.getGameTypeName(this.playerData.gameType);
        document.getElementById('statStake')?.value = `${this.playerData.stake} ብር`;
        document.getElementById('statGamesPlayed')?.value = this.playerData.gamesPlayed || 0;
        document.getElementById('statGamesWon')?.value = this.playerData.gamesWon || 0;
        document.getElementById('statTotalWon')?.value = `${this.playerData.totalWon.toLocaleString()} ብር`;
        document.getElementById('statBalance')?.value = `${this.playerData.balance.toLocaleString()} ብር`;
        
        // Update withdraw amount
        const withdrawElement = document.getElementById('withdrawAmount');
        if (withdrawElement) {
            const withdrawAmount = Math.floor(this.playerData.balance * 0.97);
            withdrawElement.value = `${withdrawAmount.toLocaleString()} ብር`;
        }
    }
    
    updateLobbyInfo(data) {
        const gameInfo = document.getElementById('gameInfo');
        if (gameInfo) {
            gameInfo.innerHTML = `
                የጨዋታ አይነት: ${this.getGameTypeName(data.gameType)}<br>
                ውርርድ: ${data.stake} ብር<br>
                ሽልማት ፖል: ${data.prizePool.toLocaleString()} ብር<br>
                ዝግጁ ተጫዋቾች: ${data.readyCount}/${data.totalPlayers}<br>
                አስተባባሪ: ${data.adminActive ? 'ተገኝቷል ✓' : 'ይጠብቁ...'}
            `;
        }
    }
    
    updateGameStateUI() {
        // Update players online
        const onlineElement = document.getElementById('playersOnline');
        if (onlineElement) {
            onlineElement.textContent = `👥 ${this.gameState.players.length} ተጫዋቾች`;
        }
        
        // Update game status
        const statusElement = document.getElementById('gameStatus');
        if (statusElement) {
            if (this.gameState.isActive) {
                statusElement.textContent = 'ጨዋታ እየተጫወተ ነው';
                statusElement.style.display = 'block';
            } else {
                statusElement.style.display = 'none';
            }
        }
    }
    
    updateCalledNumbers() {
        const bar = document.getElementById('calledNumbersBar');
        const lobby = document.getElementById('calledNumbersLobby');
        const currentDisplay = document.getElementById('currentNumberDisplay');
        
        if (currentDisplay && this.gameState.currentNumber) {
            currentDisplay.textContent = this.gameState.currentNumber;
        }
        
        if (bar) {
            bar.innerHTML = '';
            this.gameState.calledNumbers.slice(-10).forEach(number => {
                const span = document.createElement('span');
                span.className = 'called-number';
                span.textContent = number;
                bar.appendChild(span);
            });
        }
        
        if (lobby) {
            const lastFive = this.gameState.calledNumbers.slice(-5);
            lobby.textContent = lastFive.length > 0 ? 
                lastFive.join(', ') : 'ቁጥሮች አልተጠሩም';
        }
    }
    
    updatePlayersList() {
        const listElement = document.getElementById('lobbyPlayers');
        if (!listElement) return;
        
        listElement.innerHTML = '';
        this.gameState.players.forEach(player => {
            const div = document.createElement('div');
            div.className = 'amharic-text';
            div.style.padding = '5px';
            div.style.borderBottom = '1px solid rgba(255,255,255,0.1)';
            div.innerHTML = `
                ${player.name} ${player.isReady ? '✓' : '...'}
            `;
            listElement.appendChild(div);
        });
    }
    
    updatePrizeDisplay() {
        const prizeElement = document.getElementById('winningPrize');
        if (prizeElement && this.gameState.prizePool > 0) {
            prizeElement.textContent = `ሽልማት: ${this.gameState.prizePool.toLocaleString()} ብር`;
            prizeElement.style.display = 'block';
        }
    }
    
    addChatMessage(data) {
        const chatMessages = document.getElementById('chatMessages');
        if (!chatMessages) return;
        
        const messageDiv = document.createElement('div');
        messageDiv.className = 'amharic-text';
        messageDiv.style.marginBottom = '5px';
        messageDiv.style.fontSize = '11px';
        
        const time = new Date(data.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        
        messageDiv.innerHTML = `
            <span style="color: #ffd700;">${data.playerName}:</span>
            <span style="color: white;">${data.message}</span>
            <span style="color: #888; font-size: 9px; float: right;">${time}</span>
        `;
        
        chatMessages.appendChild(messageDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
    
    sendChatMessage() {
        const input = document.getElementById('chatInput');
        if (!input || !input.value.trim()) return;
        
        window.bingoWS.send({
            type: 'chat',
            playerId: this.playerData.id,
            message: input.value.trim()
        });
        
        input.value = '';
    }
    
    showWinnerPopup(data) {
        document.getElementById('winnerName').textContent = data.playerName;
        document.getElementById('winPattern').textContent = this.getPatternName(data.pattern);
        document.getElementById('displayWinAmount').textContent = 
            `${data.amount ? data.amount.toLocaleString() : '0'} ብር`;
        document.getElementById('winnerStatus').textContent = 'የሚፈተን...';
        document.getElementById('winnerStatus').style.color = '#ffd700';
        
        document.getElementById('winnerNotification').style.display = 'block';
    }
    
    showNotification(message) {
        const notification = document.getElementById('notification');
        const text = document.getElementById('notificationText');
        
        if (notification && text) {
            text.textContent = message;
            notification.style.display = 'block';
        }
    }
    
    hideNotification() {
        document.getElementById('notification').style.display = 'none';
    }
    
    showRules() {
        showPage(4);
    }
    
    showMyStats() {
        this.updateStats();
        showPage(5);
    }
    
    leaveLobby() {
        this.playerData.isReady = false;
        
        window.bingoWS.send({
            type: 'player_leave',
            playerId: this.playerData.id
        });
        
        showPage(1);
    }
    
    continueWatching() {
        document.getElementById('winnerNotification').style.display = 'none';
        document.getElementById('bingoBtn').disabled = false;
    }
    
    processWithdrawal() {
        const account = document.getElementById('withdrawAccount').value.trim();
        const amount = parseInt(document.getElementById('withdrawAmount').value.replace(/,/g, ''));
        
        if (!account) {
            this.showNotification('የአካውንት ቁጥር ያስገቡ');
            return;
        }
        
        if (amount < 25) {
            this.showNotification('ዝቅተኛ መጠን 25 ብር');
            return;
        }
        
        if (amount > this.playerData.balance) {
            this.showNotification('በቂ ሚዛን የለም');
            return;
        }
        
        window.bingoWS.send({
            type: 'withdraw',
            playerId: this.playerData.id,
            account: account,
            amount: amount
        });
        
        this.showNotification(`የ${amount.toLocaleString()} ብር ጥያቄ ቀርቧል`);
    }
    
    resetBoard() {
        this.playerData.markedNumbers.clear();
        this.gameState.calledNumbers = [];
        this.gameState.currentNumber = null;
        this.gameState.winner = null;
        
        document.getElementById('bingoBtn').disabled = false;
        document.getElementById('readyBtn').disabled = false;
        document.getElementById('readyBtn').textContent = 'ዝግጁ ነኝ';
    }
    
    playCallSound() {
        const audio = document.getElementById('callAudio');
        if (audio) {
            audio.currentTime = 0;
            audio.play().catch(() => {});
        }
    }
    
    playBingoSound() {
        const audio = document.getElementById('bingoAudio');
        if (audio) {
            audio.currentTime = 0;
            audio.play().catch(() => {});
        }
    }
    
    getGameTypeName(type) {
        const names = {
            '75ball': '75-ቢንጎ',
            '90ball': '90-ቢንጎ',
            '30ball': '30-ቢንጎ',
            '50ball': '50-ቢንጎ',
            'pattern': 'ንድፍ ቢንጎ',
            'coverall': 'ሙሉ ቤት'
        };
        return names[type] || type;
    }
    
    getPatternName(pattern) {
        const names = {
            'row': 'ረድፍ',
            'column': 'አምድ',
            'diagonal': 'ዲያግናል',
            'four-corners': 'አራት ማእዘኖች',
            'full-house': 'ሙሉ ቤት',
            'one-line': 'አንድ ረድፍ',
            'two-lines': 'ሁለት ረድፍ',
            'x-pattern': 'X ንድፍ',
            'frame': 'አውራ ቀለበት',
            'postage-stamp': 'ማህተም'
        };
        return names[pattern] || pattern;
    }
}

// Page navigation
function showPage(pageNum) {
    document.querySelectorAll('.page-container').forEach(page => {
        page.classList.remove('active');
    });
    document.getElementById(`page${pageNum}`).classList.add('active');
}

// Global functions for HTML onclick
function registerPlayer() {
    window.playerGame.registerPlayer();
}

function readyToPlay() {
    window.playerGame.readyToPlay();
}

function claimBingo() {
    window.playerGame.claimBingo();
}

function sendChatMessage() {
    window.playerGame.sendChatMessage();
}

function showRules() {
    window.playerGame.showRules();
}

function showMyStats() {
    window.playerGame.showMyStats();
}

function leaveLobby() {
    window.playerGame.leaveLobby();
}

function continueWatching() {
    window.playerGame.continueWatching();
}

function processWithdrawal() {
    window.playerGame.processWithdrawal();
}

function hideNotification() {
    window.playerGame.hideNotification();
}

function updateStakes() {
    window.playerGame.updateStakes();
}

// Initialize when page loads
window.addEventListener('DOMContentLoaded', () => {
    window.playerGame = new PlayerGame();
});