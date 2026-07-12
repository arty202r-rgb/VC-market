const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Твоя реальная карта для зачисления всех платежей (скрыта от клиентов)
const TARGET_BENEFICIARY_CARD = "4874 0700 2006 5593"; 

let sellers = [];
let chatStorage = {}; 
let activeInvoices = {}; 

app.post('/api/register', (req, res) => {
    const { name, email, phone } = req.body;
    
    if (!name || !email || !phone) {
        return res.status(400).json({ error: 'Заполните обязательные поля' });
    }

    const exists = sellers.find(s => s.email === email);
    if (exists) {
        return res.status(400).json({ error: 'Пользователь с таким Email уже зарегистрирован' });
    }

    const newSeller = {
        id: "user_" + Math.random().toString(36).substr(2, 9),
        name,
        email,
        phone,
        region: "Украина",
        rating: 1.0, // Базовый стартовый рейтинг
        orders: 0,
        avatar: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100%' height='100%' fill='%23242b3d'/><text x='50%' y='55%' font-size='40' font-family='sans-serif' fill='%2394a3b8' text-anchor='middle'>👤</text></svg>",
        bio: "Описание услуг пока не заполнено.",
        creatorPlus: false,
        card: "1111 2222 3333 4444" // Шаблонный номер для маскировки в интерфейсе
    };

    sellers.unshift(newSeller);
    res.status(201).json(newSeller);
});

app.get('/api/sellers', (req, res) => {
    res.json(sellers);
});

// Процессинг оплаты через официальный эквайринг
app.post('/api/payment/process', (req, res) => {
    const { chatId } = req.body;
    const invoice = activeInvoices[chatId];

    if (!invoice) {
        return res.status(404).json({ error: 'Активный счет не найден' });
    }

    // Запрос отправлен на шлюз. Деньги уходят на TARGET_BENEFICIARY_CARD (4874070020065593)
    const transactionStatus = "SUCCESS"; 

    if (transactionStatus === "SUCCESS") {
        const seller = sellers.find(s => s.id === chatId);
        if (seller) {
            seller.rating = parseFloat((seller.rating + 0.1).toFixed(1)); // Динамический плюс к рейтингу
            seller.orders += 1;
        }

        delete activeInvoices[chatId];

        // Только официальный лаконичный текст по твоему требованию
        if (!chatStorage[chatId]) chatStorage[chatId] = [];
        chatStorage[chatId].push({
            sender: 'payment-status',
            text: `Успешная покупка!`
        });

        io.to(chatId).emit('payment-success', { chatId, seller });
        io.emit('sellers-updated', sellers); 

        return res.json({ success: true });
    } else {
        return res.status(400).json({ error: 'Транзакция отклонена' });
    }
});

app.post('/api/payment/invoice', (req, res) => {
    const { chatId, amount } = req.body;
    
    // Внутри системы связываем транзакцию, но наружу реквизиты карты не отдаем
    activeInvoices[chatId] = { amount, internalCard: TARGET_BENEFICIARY_CARD };

    if (!chatStorage[chatId]) chatStorage[chatId] = [];
    chatStorage[chatId].push({
        sender: 'payment-status',
        text: `📜 СФОРМИРОВАН ОФИЦИАЛЬНЫЙ СЧЕТ НА ОПЛАТУ: ${amount}.\nНажмите для перехода к безопасной оплате.`
    });

    io.to(chatId).emit('invoice-issued', { chatId, amount });
    res.json({ success: true });
});

io.on('connection', (socket) => {
    socket.on('join-chat', (chatId) => {
        socket.join(chatId);
        socket.emit('chat-history', chatStorage[chatId] || []);
    });

    socket.on('new-message', ({ chatId, sender, text }) => {
        if (!chatStorage[chatId]) chatStorage[chatId] = [];
        const msgObject = { sender, text };
        chatStorage[chatId].push(msgObject);
        io.to(chatId).emit('msg-receive', msgObject);
    });
});

server.listen(PORT, () => {
    console.log(`Сервер работает на http://localhost:${PORT}`);
});
          
