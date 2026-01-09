// WebSocket client for both player and admin
class BingoWebSocket {
    constructor() {
        this.socket = null;
        this.isConnected = false;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 3000;
        this.messageHandlers = new Map();
        this.connectionCallbacks = [];
        this.playerId = null;
        this.isAdmin = window.location.search.includes('admin=true');
        this.serverUrl = this.getServerUrl();
        
        this.registerDefaultHandlers();
        this.init();
    }
    
    getServerUrl() {
        // For GitHub Pages, use wss:// on HTTPS, ws:// on localhost
        const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
        
        // Replace with your Deno Deploy server URL
        // For development: ws://localhost:8080
        // For production: wss://your-app.deno.dev
        const host = window.location.hostname === 'localhost' ? 
            'localhost:8080' : 'your-app.deno.dev';
        
        return `${protocol}${host}`;
    }
    
    init() {
        this.connect();
        
        // Auto-reconnect on visibility change
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && !this.isConnected) {
                this.connect();
            }
        });
    }
    
    connect() {
        if (this.socket && (this.socket.readyState === WebSocket.CONNECTING || 
                           this.socket.readyState === WebSocket.OPEN)) {
            return;
        }
        
        try {
            this.socket = new WebSocket(this.serverUrl);
            
            this.socket.onopen = () => {
                this.isConnected = true;
                this.reconnectAttempts = 0;
                console.log('WebSocket connected');
                this.updateConnectionStatus(true);
                
                // Send initial identification
                this.send({
                    type: 'identify',
                    isAdmin: this.isAdmin,
                    timestamp: Date.now(),
                    userAgent: navigator.userAgent
                });
                
                // Notify connection callbacks
                this.connectionCallbacks.forEach(callback => callback(true));
            };
            
            this.socket.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.handleMessage(data);
                } catch (error) {
                    console.error('Error parsing message:', error);
                }
            };
            
            this.socket.onclose = (event) => {
                this.isConnected = false;
                console.log('WebSocket disconnected:', event.code, event.reason);
                this.updateConnectionStatus(false);
                
                // Notify connection callbacks
                this.connectionCallbacks.forEach(callback => callback(false));
                
                // Attempt reconnection
                this.attemptReconnect();
            };
            
            this.socket.onerror = (error) => {
                console.error('WebSocket error:', error);
                this.updateConnectionStatus(false);
            };
            
        } catch (error) {
            console.error('Error connecting WebSocket:', error);
            this.attemptReconnect();
        }
    }
    
    attemptReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error('Max reconnection attempts reached');
            return;
        }
        
        this.reconnectAttempts++;
        const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);
        
        console.log(`Attempting reconnection ${this.reconnectAttempts} in ${delay}ms`);
        
        setTimeout(() => {
            if (!this.isConnected) {
                this.connect();
            }
        }, delay);
    }
    
    registerDefaultHandlers() {
        // Ping handler
        this.on('ping', (data) => {
            this.send({ type: 'pong', timestamp: Date.now() });
        });
        
        // Identification response
        this.on('identified', (data) => {
            this.playerId = data.playerId;
            this.isAdmin = data.isAdmin || false;
            console.log(`Identified as ${this.isAdmin ? 'Admin' : 'Player'}: ${this.playerId}`);
        });
        
        // Error handler
        this.on('error', (data) => {
            console.error('Server error:', data.message);
            this.showNotification(data.message || 'An error occurred');
        });
    }
    
    on(messageType, handler) {
        if (!this.messageHandlers.has(messageType)) {
            this.messageHandlers.set(messageType, []);
        }
        this.messageHandlers.get(messageType).push(handler);
    }
    
    off(messageType, handler) {
        if (this.messageHandlers.has(messageType)) {
            const handlers = this.messageHandlers.get(messageType);
            const index = handlers.indexOf(handler);
            if (index > -1) {
                handlers.splice(index, 1);
            }
        }
    }
    
    handleMessage(data) {
        const { type, ...payload } = data;
        
        // Log all messages in development
        if (window.location.hostname === 'localhost') {
            console.log('Received:', type, payload);
        }
        
        // Call registered handlers
        if (this.messageHandlers.has(type)) {
            this.messageHandlers.get(type).forEach(handler => {
                try {
                    handler(payload);
                } catch (error) {
                    console.error(`Error in handler for ${type}:`, error);
                }
            });
        }
        
        // Also trigger global event
        const event = new CustomEvent(`ws:${type}`, { detail: payload });
        window.dispatchEvent(event);
    }
    
    send(data) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            try {
                const message = JSON.stringify(data);
                this.socket.send(message);
                
                // Log sent messages in development
                if (window.location.hostname === 'localhost') {
                    console.log('Sent:', data.type, data);
                }
                
                return true;
            } catch (error) {
                console.error('Error sending message:', error);
                return false;
            }
        } else {
            console.warn('WebSocket not connected');
            this.showNotification('Connection lost. Reconnecting...');
            this.connect();
            return false;
        }
    }
    
    updateConnectionStatus(connected) {
        const statusElement = document.getElementById('connectionStatus');
        const serverStatus = document.getElementById('serverStatus');
        
        if (statusElement) {
            statusElement.textContent = connected ? 'Connected' : 'Disconnected';
            statusElement.className = `connection-status ${connected ? 'connected' : 'disconnected'}`;
        }
        
        if (serverStatus) {
            serverStatus.textContent = connected ? 'Server connected ✓' : 'Connecting to server...';
            serverStatus.style.color = connected ? '#28a745' : '#ff6b6b';
        }
        
        // Enable/disable start button
        const startBtn = document.getElementById('startBtn');
        if (startBtn) {
            startBtn.disabled = !connected;
        }
        
        const loginBtn = document.getElementById('loginBtn');
        if (loginBtn) {
            loginBtn.disabled = !connected;
        }
    }
    
    showNotification(message) {
        // Implementation depends on UI framework
        console.log('Notification:', message);
        
        // Simple alert for now
        if (typeof window.showNotification === 'function') {
            window.showNotification(message);
        } else {
            alert(message);
        }
    }
    
    onConnectionChange(callback) {
        this.connectionCallbacks.push(callback);
    }
    
    disconnect() {
        if (this.socket) {
            this.socket.close(1000, 'User initiated disconnect');
        }
    }
}

// Global WebSocket instance
window.bingoWS = new BingoWebSocket();