const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const bcrypt = require('bcryptjs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());

// Bases de données temporaires en mémoire
const users = []; // [{ id, username, passwordHash, number }]
const groups = []; // [{ id, name, members: [] }]
const messages = []; // [{ id, type: 'private'|'group', fromNum, fromName, target, message, timestamp }]
const connectedSockets = {}; // { "+TALK-XXXX": socket.id }

// Générateur de numéro TalkApp unique
function generateTalkAppNumber() {
  let uniqueNumber;
  let exists = true;
  while (exists) {
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    uniqueNumber = `+TALK-${randomDigits}`;
    exists = users.some(u => u.number === uniqueNumber);
  }
  return uniqueNumber;
}

// Générateur d'ID de Groupe
function generateGroupID() {
  let groupID;
  let exists = true;
  while (exists) {
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    groupID = `#GROUP-${randomDigits}`;
    exists = groups.some(g => g.id === groupID);
  }
  return groupID;
}

// 1. Interface Web Moderne & Interactive
app.get('/', (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TalkApp 💬 - Sécurisé & Moderne</title>
  <style>
    :root {
      --primary: #008069;
      --primary-dark: #006e5a;
      --bg-main: #f0f2f5;
      --chat-bg: #efeae2;
      --msg-sent: #d9fdd3;
      --text-dark: #111b21;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Helvetica, Arial, sans-serif; }
    body { background: linear-gradient(135deg, #128c7e 0%, #075e54 100%); height: 100vh; display: flex; justify-content: center; align-items: center; }

    .app-container { background: white; width: 95%; max-width: 1000px; height: 92vh; border-radius: 16px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.25); }

    /* Header */
    .header { background: var(--primary); color: white; padding: 15px 25px; display: flex; justify-content: space-between; align-items: center; }
    .header h1 { font-size: 1.4rem; font-weight: 700; display: flex; align-items: center; gap: 8px; }
    .user-badge { background: rgba(255, 255, 255, 0.2); padding: 6px 14px; border-radius: 20px; font-size: 0.85rem; font-weight: 600; }

    /* Auth Screens */
    .auth-screen { flex: 1; display: flex; justify-content: center; align-items: center; background: var(--bg-main); padding: 20px; }
    .auth-card { background: white; padding: 35px; border-radius: 16px; width: 100%; max-width: 400px; box-shadow: 0 4px 15px rgba(0,0,0,0.08); text-align: center; }
    .auth-card h2 { color: var(--primary); margin-bottom: 8px; }
    .auth-card p { color: #667781; font-size: 0.9rem; margin-bottom: 20px; }
    .auth-card input { width: 100%; padding: 12px; margin: 8px 0; border: 1px solid #e9edef; border-radius: 8px; font-size: 0.95rem; background: #f8f9fa; outline: none; }
    .auth-card button { width: 100%; padding: 12px; background: var(--primary); color: white; border: none; border-radius: 8px; font-size: 1rem; font-weight: bold; cursor: pointer; margin-top: 10px; transition: 0.2s; }
    .auth-card button:hover { background: var(--primary-dark); }
    .auth-toggle { margin-top: 15px; font-size: 0.85rem; color: #00a884; cursor: pointer; font-weight: 600; }

    /* Main Dashboard Layout */
    .main-dashboard { display: flex; flex: 1; height: 100%; overflow: hidden; }

    /* Sidebar Navigation Tabs */
    .sidebar { width: 320px; background: white; border-right: 1px solid #e9edef; display: flex; flex-direction: column; }
    .tabs-header { display: flex; background: #f0f2f5; border-bottom: 1px solid #e9edef; }
    .tab-btn { flex: 1; padding: 12px; border: none; background: none; font-weight: bold; color: #54656f; cursor: pointer; font-size: 0.85rem; border-bottom: 3px solid transparent; }
    .tab-btn.active { color: var(--primary); border-bottom-color: var(--primary); background: white; }

    .tab-content { flex: 1; overflow-y: auto; padding: 15px; }

    .item-card { background: #f8f9fa; padding: 12px; border-radius: 10px; margin-bottom: 10px; cursor: pointer; transition: 0.2s; border: 1px solid #e9edef; }
    .item-card:hover { background: #e9edef; }
    .item-card h4 { font-size: 0.95rem; color: var(--text-dark); }
    .item-card p { font-size: 0.8rem; color: #667781; }

    /* Chat Area */
    .chat-area { flex: 1; display: flex; flex-direction: column; background: var(--chat-bg); }
    .chat-header { background: #f0f2f5; padding: 12px 20px; border-bottom: 1px solid #e9edef; font-weight: bold; color: var(--text-dark); }
    .messages-box { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
    
    .message { max-width: 65%; padding: 9px 14px; border-radius: 10px; font-size: 0.95rem; line-height: 1.4; word-wrap: break-word; box-shadow: 0 1px 2px rgba(0,0,0,0.1); }
    .message.sent { background: var(--msg-sent); align-self: flex-end; border-top-right-radius: 2px; }
    .message.received { background: white; align-self: flex-start; border-top-left-radius: 2px; }
    .message .sender { font-size: 0.75rem; color: var(--primary); font-weight: bold; display: block; margin-bottom: 2px; }

    .input-area { padding: 12px 18px; background: #f0f2f5; display: flex; gap: 10px; align-items: center; }
    .input-area input { padding: 12px; border: 1px solid #e9edef; border-radius: 8px; font-size: 0.95rem; outline: none; }
    .input-area input[type="text"] { flex: 1; }
    .input-area button { padding: 12px 22px; background: var(--primary); color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; }

    .hidden { display: none !important; }
  </style>
  <script src="/socket.io/socket.io.js"></script>
</head>
<body>

  <div class="app-container">
    <div class="header">
      <h1>🚀 TalkApp</h1>
      <div id="userBadge" class="user-badge hidden">Non connecté</div>
    </div>

    <!-- Écran de Connexion / Inscription -->
    <div id="authScreen" class="auth-screen">
      <!-- Formulaire de Connexion -->
      <div id="loginCard" class="auth-card">
        <h2>Se Connecter</h2>
        <p>Entrez votre numéro +TALK et votre mot de passe pour vous connecter sur n'importe quel appareil.</p>
        <input type="text" id="loginNumber" placeholder="Numéro (ex: +TALK-1234)" />
        <input type="password" id="loginPassword" placeholder="Mot de passe" />
        <button onclick="loginUser()">Se connecter</button>
        <div class="auth-toggle" onclick="toggleAuth('register')">Pas encore de compte ? S'inscrire</div>
      </div>

      <!-- Formulaire d'Inscription -->
      <div id="registerCard" class="auth-card hidden">
        <h2>Créer un Compte</h2>
        <p>Obtenez votre numéro unique +TALK sécurisé.</p>
        <input type="text" id="regUsername" placeholder="Choisissez un Pseudo" />
        <input type="password" id="regPassword" placeholder="Choisissez un Mot de passe" />
        <button onclick="registerUser()">Créer mon compte +TALK</button>
        <div class="auth-toggle" onclick="toggleAuth('login')">Déjà un compte ? Se connecter</div>
      </div>
    </div>

    <!-- Application Principale -->
    <div id="mainApp" class="main-dashboard hidden">
      <!-- Barre latérale avec Onglets -->
      <div class="sidebar">
        <div class="tabs-header">
          <button class="tab-btn active" onclick="switchTab('chats')">💬 Chats</button>
          <button class="tab-btn" onclick="switchTab('groups')">👥 Groupes</button>
          <button class="tab-btn" onclick="switchTab('settings')">⚙️ Profil</button>
        </div>

        <!-- Onglet 1 : Chats Privés -->
        <div id="tabChats" class="tab-content">
          <p style="font-size:0.8rem; color:#666; margin-bottom:10px;">Démarrer une discussion privée :</p>
          <input type="text" id="targetPrivateNum" placeholder="N° +TALK-XXXX" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:6px; margin-bottom:10px;" />
          <button onclick="startPrivateChat()" style="width:100%; padding:8px; background:var(--primary); color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">Ouvrir le chat</button>
        </div>

        <!-- Onglet 2 : Groupes -->
        <div id="tabGroups" class="tab-content hidden">
          <h4 style="margin-bottom:8px; color:var(--primary);">Créer un groupe</h4>
          <input type="text" id="groupNameInput" placeholder="Nom du groupe" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:6px; margin-bottom:6px;" />
          <input type="text" id="groupMembersInput" placeholder="N° des membres (ex: +TALK-1234, +TALK-5678)" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:6px; margin-bottom:8px;" />
          <button onclick="createGroup()" style="width:100%; padding:8px; background:var(--primary); color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer; margin-bottom:15px;">Créer</button>
          
          <hr style="border:0; border-top:1px solid #eee; margin-bottom:10px;">
          <p style="font-size:0.8rem; color:#666; margin-bottom:8px;">Rejoindre/Ouvrir un groupe :</p>
          <input type="text" id="targetGroupId" placeholder="ID (ex: #GROUP-1234)" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:6px; margin-bottom:8px;" />
          <button onclick="startGroupChat()" style="width:100%; padding:8px; background:#54656f; color:white; border:none; border-radius:6px; font-weight:bold; cursor:pointer;">Ouvrir le groupe</button>
        </div>

        <!-- Onglet 3 : Paramètres & Identifiants -->
        <div id="tabSettings" class="tab-content hidden">
          <h4 style="color:var(--primary); margin-bottom:10px;">Mes Identifiants</h4>
          <div style="background:#f8f9fa; padding:12px; border-radius:8px; font-size:0.9rem; line-height:1.6;">
            <p><b>Pseudo :</b> <span id="settingUsername"></span></p>
            <p><b>Mon N° +TALK :</b> <span id="settingNumber" style="color:var(--primary); font-weight:bold;"></span></p>
          </div>
          <p style="font-size:0.8rem; color:#666; margin-top:12px;">Conservez précieusement votre numéro +TALK et votre mot de passe pour vous connecter sur un autre appareil.</p>
          <button onclick="logout()" style="width:100%; padding:10px; background:#ea4335; color:white; border:none; border-radius:8px; font-weight:bold; cursor:pointer; margin-top:20px;">Se déconnecter</button>
        </div>
      </div>

      <!-- Zone de Chat Principale -->
      <div class="chat-area">
        <div class="chat-header" id="activeChatHeader">
          Sélectionnez ou démarrez une conversation
        </div>

        <div class="messages-box" id="messagesBox"></div>

        <div class="input-area">
          <input type="text" id="msgInput" placeholder="Écrivez un message..." onkeypress="handleKeyPress(event)" />
          <button onclick="sendMessage()">Envoyer</button>
        </div>
      </div>
    </div>
  </div>

  <script>
    const socket = io();
    let currentUser = null;
    let activeChat = { type: null, target: null }; // { type: 'private'|'group', target: '+TALK-XXXX'|'#GROUP-XXXX' }

    function toggleAuth(mode) {
      if (mode === 'register') {
        document.getElementById('loginCard').classList.add('hidden');
        document.getElementById('registerCard').classList.remove('hidden');
      } else {
        document.getElementById('registerCard').classList.add('hidden');
        document.getElementById('loginCard').classList.remove('hidden');
      }
    }

    async function registerUser() {
      const username = document.getElementById('regUsername').value.trim();
      const password = document.getElementById('regPassword').value.trim();

      if (!username || !password) return alert("Remplissez tous les champs !");

      const res = await fetch('/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const data = await res.json();
      if (res.status === 201) {
        alert("Compte créé avec succès ! Votre numéro : " + data.user.number);
        loginSuccess(data.user);
      } else {
        alert(data.error);
      }
    }

    async function loginUser() {
      const number = document.getElementById('loginNumber').value.trim();
      const password = document.getElementById('loginPassword').value.trim();

      if (!number || !password) return alert("Remplissez tous les champs !");

      const res = await fetch('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number, password })
      });

      const data = await res.json();
      if (res.status === 200) {
        loginSuccess(data.user);
      } else {
        alert(data.error);
      }
    }

    function loginSuccess(user) {
      currentUser = user;
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('mainApp').classList.remove('hidden');

      const badge = document.getElementById('userBadge');
      badge.textContent = user.username + " (" + user.number + ")";
      badge.classList.remove('hidden');

      document.getElementById('settingUsername').textContent = user.username;
      document.getElementById('settingNumber').textContent = user.number;

      // Connexion au WebSocket
      socket.emit('register_socket', user.number);
    }

    function logout() {
      location.reload();
    }

    function switchTab(tabName) {
      document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(content => content.classList.add('hidden'));

      if (tabName === 'chats') {
        event.target.classList.add('active');
        document.getElementById('tabChats').classList.remove('hidden');
      } else if (tabName === 'groups') {
        event.target.classList.add('active');
        document.getElementById('tabGroups').classList.remove('hidden');
      } else if (tabName === 'settings') {
        event.target.classList.add('active');
        document.getElementById('tabSettings').classList.remove('hidden');
      }
    }

    function startPrivateChat() {
      const targetNum = document.getElementById('targetPrivateNum').value.trim();
      if (!targetNum) return alert("Entrez un numéro +TALK !");
      activeChat = { type: 'private', target: targetNum };
      document.getElementById('activeChatHeader').textContent = "🔒 Discussion privée avec " + targetNum;
      document.getElementById('messagesBox').innerHTML = '';
    }

    function startGroupChat() {
      const groupId = document.getElementById('targetGroupId').value.trim();
      if (!groupId) return alert("Entrez un ID de groupe !");
      activeChat = { type: 'group', target: groupId };
      document.getElementById('activeChatHeader').textContent = "👥 Groupe : " + groupId;
      document.getElementById('messagesBox').innerHTML = '';
    }

    async function createGroup() {
      const groupName = document.getElementById('groupNameInput').value.trim();
      const membersRaw = document.getElementById('groupMembersInput').value.trim();

      if (!groupName) return alert("Nom du groupe requis !");

      let members = membersRaw.split(',').map(m => m.trim()).filter(m => m !== "");
      if (!members.includes(currentUser.number)) members.push(currentUser.number);

      const res = await fetch('/create-group', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupName, members })
      });

      const data = await res.json();
      alert("Groupe créé avec succès ! ID du groupe : " + data.group.id);
      document.getElementById('groupNameInput').value = '';
      document.getElementById('groupMembersInput').value = '';
      
      // Ouvrir directement le tchat du groupe
      document.getElementById('targetGroupId').value = data.group.id;
      startGroupChat();
    }

    function sendMessage() {
      const message = document.getElementById('msgInput').value.trim();
      if (!message) return;
      if (!activeChat.type || !activeChat.target) return alert("Ouvrez d'abord une conversation dans la barre latérale !");

      if (activeChat.type === 'private') {
        socket.emit('private_message', {
          fromNum: currentUser.number,
          fromName: currentUser.username,
          toNum: activeChat.target,
          message: message
        });
        appendMessage(message, 'sent', 'Moi');
      } else {
        socket.emit('group_message', {
          fromNum: currentUser.number,
          fromName: currentUser.username,
          groupId: activeChat.target,
          message: message
        });
        appendMessage(message, 'sent', 'Moi');
      }

      document.getElementById('msgInput').value = '';
    }

    function handleKeyPress(e) {
      if (e.key === 'Enter') sendMessage();
    }

    function appendMessage(text, type, senderName) {
      const box = document.getElementById('messagesBox');
      const msgDiv = document.createElement('div');
      msgDiv.className = 'message ' + type;
      msgDiv.innerHTML = '<span class="sender">' + senderName + '</span>' + text;
      box.appendChild(msgDiv);
      box.scrollTop = box.scrollHeight;
    }

    socket.on('receive_message', (data) => {
      if (activeChat.type === 'private' && activeChat.target === data.fromNum) {
        appendMessage(data.message, 'received', data.fromName);
      }
    });

    socket.on('receive_group_message', (data) => {
      if (activeChat.type === 'group' && activeChat.target === data.groupId) {
        appendMessage(data.message, 'received', data.fromName);
      }
    });
  </script>
</body>
</html>
  `);
});

// 2. Route : Inscription sécurisée (Mots de passe hachés)
app.post('/register', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Pseudo et mot de passe requis." });
  }

  // Hachage du mot de passe avec bcrypt
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const newUser = {
    id: users.length + 1,
    username: username,
    passwordHash: passwordHash,
    number: generateTalkAppNumber()
  };

  users.push(newUser);

  res.status(201).json({
    message: "Compte créé avec succès !",
    user: { id: newUser.id, username: newUser.username, number: newUser.number }
  });
});

// 3. Route : Connexion Sécurisée (Multi-appareils)
app.post('/login', async (req, res) => {
  const { number, password } = req.body;

  const user = users.find(u => u.number === number);
  if (!user) {
    return res.status(404).json({ error: "Numéro TalkApp introuvable." });
  }

  // Vérification du mot de passe haché
  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    return res.status(400).json({ error: "Mot de passe incorrect." });
  }

  res.status(200).json({
    message: "Connexion réussie !",
    user: { id: user.id, username: user.username, number: user.number }
  });
});

// 4. Route : Création de Groupe
app.post('/create-group', (req, res) => {
  const { groupName, members } = req.body;

  if (!groupName || !members || members.length === 0) {
    return res.status(400).json({ error: "Nom et membres requis." });
  }

  const newGroup = {
    id: generateGroupID(),
    name: groupName,
    members: members
  };

  groups.push(newGroup);
  res.status(201).json({ message: "Groupe créé !", group: newGroup });
});

// 5. WebSockets
io.on('connection', (socket) => {

  socket.on('register_socket', (talkNumber) => {
    connectedSockets[talkNumber] = socket.id;
    console.log(`🟢 ${talkNumber} s'est connecté.`);
  });

  socket.on('private_message', (data) => {
    const recipientSocketId = connectedSockets[data.toNum];
    if (recipientSocketId) {
      io.to(recipientSocketId).emit('receive_message', {
        fromNum: data.fromNum,
        fromName: data.fromName,
        message: data.message
      });
    }
  });

  socket.on('group_message', (data) => {
    const group = groups.find(g => g.id === data.groupId);
    if (group) {
      group.members.forEach(memberNum => {
        if (memberNum !== data.fromNum && connectedSockets[memberNum]) {
          io.to(connectedSockets[memberNum]).emit('receive_group_message', {
            fromNum: data.fromNum,
            fromName: data.fromName,
            groupId: group.id,
            message: data.message
          });
        }
      });
    }
  });

  socket.on('disconnect', () => {
    for (let number in connectedSockets) {
      if (connectedSockets[number] === socket.id) {
        delete connectedSockets[number];
        break;
      }
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`\n=================================`);
  console.log(`🚀 TalkApp Sécurisé est lancé !`);
  console.log(`👉 Ouvrez : http://localhost:${PORT}`);
  console.log(`=================================\n`);
});
