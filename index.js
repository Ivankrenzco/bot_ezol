const { makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const pino = require('pino');
const express = require('express');

// --- PENGATURAN ---
const API_KEY = 'AIzaSyBAMj0vGNLH4vNitGIhLfbYAgGjOR-0QUg'; 
const PACAR_NUMBER = '628986650400'; // Nomor pacar (tanpa @s.whatsapp.net, cukup angkanya)
// ------------------

const app = express();
const port = process.env.PORT || 3000;

// Supaya bot tetap dianggap "hidup" oleh server
app.get('/', (req, res) => res.send('Bot Ezol is Running!'));
app.listen(port, () => console.log(`Server nyala di port ${port}`));

const genAI = new GoogleGenerativeAI(API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-pro"});

async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');

    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: false, // Kita pakai Pairing Code biar gampang
        logger: pino({ level: "silent" }),
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    // Minta Pairing Code kalau belum login
    if (!sock.authState.creds.me && !sock.authState.creds.registered) {
        // Tunggu sebentar biar siap
        setTimeout(async () => {
            const code = await sock.requestPairingCode('628986650400'); // Ganti dengan NOMOR HP YANG JADI BOT (Nomor Cadanganmu)
            console.log(`\n⚠️ KODE PAIRING KAMU: ${code} ⚠️\n`);
        }, 3000);
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const shouldReconnect = (lastDisconnect.error)?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) {
                connectToWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('✅ Bot Berhasil Terhubung ke WA!');
        }
    });

    sock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const sender = msg.key.remoteJid;
        const textnya = msg.message.conversation || msg.message.extendedTextMessage?.text;

        // Cek apakah chat dari Pacar
        if (sender.includes(PACAR_NUMBER)) {
            try {
                // Tanda sedang mengetik...
                await sock.sendPresenceUpdate('composing', sender);

                const prompt = `
                Kamu adalah asisten pacar yang pengertian. 
                User: ${textnya}
                `;

                const result = await model.generateContent(prompt);
                const response = await result.response;
                const replyText = response.text();

                await sock.sendMessage(sender, { text: replyText });
            } catch (err) {
                console.log("Error Gemini:", err);
            }
        }
    });
}

connectToWhatsApp();
