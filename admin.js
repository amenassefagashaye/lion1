// Admin game logic
class AdminGame {
    constructor() {
        this.adminData = {
            id: null,
            isAuthenticated: false,
            lastActivity: Date.now()
        };
        
        this.gameState = {
            isActive: false,
            gameType: '75ball',
            stake: 25,
            calledNumbers: [],
            players: [],
            readyPlayers: [],
            prizePool: 0,
            totalPool: 0,
            todayWinners: 0,
            pendingWinner: null,
            serverStartTime: Date.now()
        };
        
        this.init();
    }
    
    init() {
        // Setup WebSocket handlers
        this.setupWebSocketHandlers();
        
        // Setup UI event listeners
        this.setupEventListeners();
        
        // Start server uptime timer
        this.startUptimeTimer();
        
        // Log system start
        this.addLog('System initialized', 'info');
    }
    
    setupWebSocketHandlers() {
        const ws = window.bingoWS;
        
        // Admin authentication response
        ws.on('admin_authenticated', (data) => {
            this.adminData.id = data.adminId;
            this.adminData.isAuthenticated = true;
            
            this.addLog('Admin authenticated successfully', 'success');
            
            // Move to dashboard
            showPage(1);
            
            // Request current game state
            ws.send({ type: 'get_game_state' });
        });
        
        // Authentication failed
        ws.on('auth_failed', (data) => {
            this.addLog(`Authentication failed: ${data.reason}`, 'error');
            this.showNotification('የተሳሳተ ፓስዎርድ');
        });
        
        // Game state update
        ws.on('game_state', (data) => {
            this.gameState = { ...this.gameState, ...data };
            this.updateDashboard();
        });
        
        // Players update
        ws.on('players_update', (data) => {
            this.gameState.players = data.players;
            this.gameState.readyPlayers = data.readyPlayers || [];
            this.gameState.prizePool = data.prizePool || 0;
            this.updatePlayersList();
            this.updateStats();
        });
        
        // Bingo claim received
        ws.on('bingo_claimed', (data) => {
            this.gameState.pendingWinner = data;
            this.showWinnerVerification(data);
            
            this.addLog(`Bingo claim from ${data.playerName}`, 'warning');
        });
        
        // Player joined
        ws.on('player_joined', (data) => {
            this.addLog(`${data.playerName} joined the game`, 'info');
        });
        
        // Player left
        ws.on('player_left', (data) => {
            this.addLog(`${data.playerName} left the game`, 'info');
        });
        
        // Game started
        ws.on('game_started', (data) => {
            this.gameState.isActive = true;
            this.updateGameControls();
            this.addLog('Game started', 'success');
        });
        
        // Game ended
        ws.on('game_ended', (data) => {
            this.gameState.isActive = false;
            this.updateGameControls();
            this.addLog('Game ended', 'info');
        });
        
        // Number called
        ws.on('number_called', (data) => {
            this.gameState.calledNumbers.push(data.number);
            this.updateCalledNumbers();
            this.addLog(`Number called: ${data.number}`, 'info');
        });
    }
    
    setupEventListeners() {
        // Admin login
        document.getElementById('adminPassword')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.adminLogin();
            }
        });
        
        // Game type change
        document.getElementById('adminGameType')?.addEventListener('change', (e) => {
            this.gameState.gameType = e.target.value;
        });
        
        // Stake change
        document.getElementById('adminStake')?.addEventListener('change', (e) => {
            this.gameState.stake = parseInt(e.target.value);
        });
    }
    
    adminLogin() {
        const password = document.getElementById('adminPassword').value;
        
        if (!password) {
            this.showNotification('ፓስዎርድ ያስገቡ');
            return;
        }
        
        window.bingoWS.send({
            type: 'admin_login',
            password: password
        });
        
        this.addLog('Admin login attempt', 'info');
    }
    
    startGame() {
        if (this.gameState.isActive) {
            this.showNotification('ጨዋታ እየተጫወተ ነው');
            return;
        }
        
        if (this.gameState.readyPlayers.length < 2) {
            this.showNotification('ቢያንስ 2 ዝግጁ ተጫዋቾች ያስፈልጋል');
            return;
        }
        
        const gameType = document.getElementById('adminGameType').value;
        const stake = parseInt(document.getElementById('adminStake').value);
        
        window.bingoWS.send({
            type: 'start_game',
            gameType: gameType,
            stake: stake
        });
        
        this.addLog(`Starting ${gameType} game with stake ${stake}`, 'success');
    }
    
    stopGame() {
        if (!this.gameState.isActive) {
            this.showNotification('ምንም ንቁ ጨዋታ የለም');
            return;
        }
        
        window.bingoWS.send({
            type: 'stop_game'
        });
        
        this.addLog('Game stopped by admin', 'warning');
    }
    
    callNextNumber() {
        if (!this.gameState.isActive) {
            this.showNotification('ጨዋታ አልጀመረም');
            return;
        }
        
        window.bingoWS.send({
            type: 'call_number'
        });
    }
    
    resetGame() {
        if (confirm('እርግጠኛ ነዎት? ይህ ሁሉንም የጨዋታ መረጃ ዳግም ይጀምራል።')) {
            window.bingoWS.send({
                type: 'reset_game'
            });
            
            this.addLog('Game reset by admin', 'warning');
        }
    }
    
    approveWinner() {
        if (!this.gameState.pendingWinner) return;
        
        const winner = this.gameState.pendingWinner;
        
        window.bingoWS.send({
            type: 'approve_winner',
            playerId: winner.playerId,
            amount: this.calculatePrizeAmount()
        });
        
        this.addLog(`Winner approved: ${winner.playerName}`, 'success');
        
        // Update today's winners count
        this.gameState.todayWinners++;
        this.updateStats();
        
        this.closeVerification();
    }
    
    rejectWinner() {
        if (!this.gameState.pendingWinner) return;
        
        const winner = this.gameState.pendingWinner;
        
        window.bingoWS.send({
            type: 'reject_winner',
            playerId: winner.playerId,
            reason: 'Invalid pattern'
        });
        
        this.addLog(`Winner rejected: ${winner.playerName}`, 'error');
        
        this.closeVerification();
    }
    
    calculatePrizeAmount() {
        // Calculate prize based on ready players and stake
        const playerCount = this.gameState.readyPlayers.length;
        const stake = this.gameState.stake;
        
        // 80% of total pool, minus 3% service fee
        const totalPool = playerCount * stake;
        const prize = Math.floor(totalPool * 0.8 * 0.97);
        
        return prize;
    }
    
    showWinnerVerification(data) {
        const panel = document.getElementById('winnerVerificationPanel');
        const nameElement = document.getElementById('winnerPlayerName');
        const phoneElement = document.getElementById('winnerPlayerPhone');
        const patternElement = document.getElementById('winnerPattern');
        const amountElement = document.getElementById('winnerAmount');
        const boardElement = document.getElementById('winnerBoardPreview');
        
        if (!panel) return;
        
        nameElement.textContent = data.playerName;
        phoneElement.textContent = data.playerPhone;
        patternElement.textContent = this.getPatternName(data.pattern);
        amountElement.textContent = `${this.calculatePrizeAmount().toLocaleString()} ብር`;
        
        // Create a preview of the player's board (simplified)
        boardElement.innerHTML = this.createBoardPreview(data);
        
        panel.style.display = 'block';
    }
    
    createBoardPreview(data) {
        // This would create a visual representation of the player's board
        // For now, return a simple text representation
        return `
            <div class="amharic-text" style="text-align: center; padding: 20px;">
                የተጠሩ ቁጥሮች: ${data.markedNumbers?.join(', ') || 'None'}<br><br>
                ንድፍ: ${this.getPatternName(data.pattern)}<br><br>
                የተሸነፈበት ጊዜ: ${new Date(data.timestamp).toLocaleTimeString()}
            </div>
        `;
    }
    
    closeVerification() {
        document.getElementById('winnerVerificationPanel').style.display = 'none';
        this.gameState.pendingWinner = null;
    }
    
    updateDashboard() {
        this.updateStats();
        this.updatePlayersList();
        this.updateCalledNumbers();
        this.updateGameControls();
    }
    
    updateStats() {
        // Update player counts
        document.getElementById('totalPlayers').textContent = this.gameState.players.length;
        document.getElementById('readyPlayers').textContent = this.gameState.readyPlayers.length;
        document.getElementById('activeGames').textContent = this.gameState.isActive ? '1' : '0';
        document.getElementById('totalPool').textContent = 
            (this.gameState.players.length * this.gameState.stake).toLocaleString();
        document.getElementById('todayWinners').textContent = this.gameState.todayWinners;
    }
    
    updatePlayersList() {
        const listElement = document.getElementById('playersList');
        if (!listElement) return;
        
        listElement.innerHTML = '';
        
        this.gameState.players.forEach(player => {
            const row = document.createElement('div');
            row.className = 'player-row';
            
            if (player.isReady) row.classList.add('ready');
            if (!player.connected) row.classList.add('disconnected');
            
            // Calculate time connected
            const connectTime = new Date(player.joinTime);
            const now = new Date();
            const hoursConnected = Math.floor((now - connectTime) / (1000 * 60 * 60));
            const minutesConnected = Math.floor((now - connectTime) / (1000 * 60)) % 60;
            
            row.innerHTML = `
                <div>
                    <div class="status-dot ${player.connected ? 
                        (player.isReady ? 'status-ready' : 'status-connected') : ''}"></div>
                </div>
                <div class="amharic-text">${player.name}</div>
                <div>${player.phone}</div>
                <div class="amharic-text">${this.getGameTypeName(player.gameType)}</div>
                <div>${player.stake} ብር</div>
                <div>${hoursConnected > 0 ? `${hoursConnected}ሰ` : ''}${minutesConnected}ሰ</div>
                <div>${player.balance?.toLocaleString() || '0'} ብር</div>
                <div>
                    <button class="control-btn btn-danger" style="padding: 2px 5px; font-size: 10px;"
                            onclick="adminGame.kickPlayer('${player.id}')">
                        አስወጣ
                    </button>
                </div>
            `;
            
            listElement.appendChild(row);
        });
    }
    
    updateCalledNumbers() {
        const grid = document.getElementById('calledNumbersGrid');
        const count = document.getElementById('calledCount');
        
        if (!grid) return;
        
        grid.innerHTML = '';
        count.textContent = this.gameState.calledNumbers.length;
        
        this.gameState.calledNumbers.forEach(number => {
            const badge = document.createElement('div');
            badge.className = 'called-number-badge';
            badge.textContent = number;
            grid.appendChild(badge);
        });
        
        // Scroll to latest
        grid.scrollTop = grid.scrollHeight;
    }
    
    updateGameControls() {
        const startBtn = document.getElementById('startGameBtn');
        const stopBtn = document.getElementById('stopGameBtn');
        const callBtn = document.getElementById('callNumberBtn');
        
        if (this.gameState.isActive) {
            startBtn.disabled = true;
            stopBtn.disabled = false;
            callBtn.disabled = false;
        } else {
            startBtn.disabled = false;
            stopBtn.disabled = true;
            callBtn.disabled = true;
        }
    }
    
    startUptimeTimer() {
        setInterval(() => {
            const uptime = Date.now() - this.gameState.serverStartTime;
            const hours = Math.floor(uptime / (1000 * 60 * 60));
            const minutes = Math.floor((uptime % (1000 * 60 * 60)) / (1000 * 60));
            
            const element = document.getElementById('serverUptime');
            if (element) {
                element.textContent = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
            }
        }, 60000); // Update every minute
    }
    
    addLog(message, type = 'info') {
        const logElement = document.getElementById('systemLog');
        if (!logElement) return;
        
        const logMessage = document.createElement('div');
        logMessage.className = `log-message log-${type}`;
        
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        
        logMessage.innerHTML = `
            <span style="color: #888;">[${time}]</span>
            <span style="margin-left: 5px;">${message}</span>
        `;
        
        logElement.appendChild(logMessage);
        logElement.scrollTop = logElement.scrollHeight;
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
    
    kickPlayer(playerId) {
        if (confirm('እርግጠኛ ነዎት? ይህ ተጫዋቹን ያስወጣል።')) {
            window.bingoWS.send({
                type: 'kick_player',
                playerId: playerId
            });
            
            this.addLog(`Player ${playerId} kicked by admin`, 'warning');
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
function adminLogin() {
    window.adminGame.adminLogin();
}

function startGame() {
    window.adminGame.startGame();
}

function stopGame() {
    window.adminGame.stopGame();
}

function callNextNumber() {
    window.adminGame.callNextNumber();
}

function resetGame() {
    window.adminGame.resetGame();
}

function approveWinner() {
    window.adminGame.approveWinner();
}

function rejectWinner() {
    window.adminGame.rejectWinner();
}

function closeVerification() {
    window.adminGame.closeVerification();
}

function hideNotification() {
    window.adminGame.hideNotification();
}

// Initialize when page loads
window.addEventListener('DOMContentLoaded', () => {
    window.adminGame = new AdminGame();
});