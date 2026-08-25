import { Telegraf, Markup } from 'telegraf';
import fs from 'fs';
import path from 'path';
import { doLookup, doBanV1, doBind, doFind, doCreation, doDeviceCheck } from './lib/mlbb-api.js';

// Konfigurasi Utama
const BOT_TOKEN = process.env.BOT_TOKEN || '8828455689:AAERygO83whvzIFFN4ng2v3zTG8PJaEBNbg';
const OWNER_ID = 7533630775;
const CHANNEL_ID = '-1003349106139';
const CHANNEL_USERNAME = 'manzzyi'; 
const BANNER_URL = 'https://raw.githubusercontent.com/ManzzyGacor/Urlmanzzy/main/file_1785601491539_427.jpg';
const QRIS_IMAGE_URL = 'https://raw.githubusercontent.com/ManzzyGacor/Urlmanzzy/main/file_1786547530649_349.jpg';
const OWNER_CONTACT = '@Manjikeduwa';

const bot = new Telegraf(BOT_TOKEN);

// Path Database JSON
const DB_FILE = path.resolve('database.json');

// Inisialisasi Database JSON jika belum ada
if (!fs.existsSync(DB_FILE)) {
  const initialData = {
    users: {},
    settings: { maintenance: 'OFF' },
    transactions: {}
  };
  fs.writeFileSync(DB_FILE, JSON.stringify(initialData, null, 2));
}

// Fungsi Helper Baca/Tulis Database JSON
function readDB() {
  try {
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    return { users: {}, settings: { maintenance: 'OFF' }, transactions: {} };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// Helper: Membersihkan karakter khusus agar bot tidak crash
function escapeMd(text) {
  if (!text) return 'User';
  return text.toString().replace(/[_*`\[\]]/g, '');
}

// ==========================================
// ⏰ AUTO BACKUP DATABASE TIAP 1 JAM KE OWNER
// ==========================================
setInterval(async () => {
  try {
    if (fs.existsSync(DB_FILE)) {
      await bot.telegram.sendDocument(OWNER_ID, { source: DB_FILE }, {
        caption: `🕒 *AUTO BACKUP DATABASE*\n📅 Waktu: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`,
        parse_mode: 'Markdown'
      });
      console.log('✅ Auto backup database berhasil dikirim ke Owner.');
    }
  } catch (err) {
    console.error('❌ Gagal melakukan auto backup:', err.message);
  }
}, 60 * 60 * 1000); // 1 Jam sekali

// State sementara untuk menangkap bukti transfer user & input device_id
const waitingProof = new Map(); 
const waitingDeviceInput = new Map(); // userId -> mode (valid / ban / info)

// Middleware: Cek Maintenance & Wajib Follow Channel
bot.use(async (ctx, next) => {
  if (!ctx.from) return next();
  const userId = ctx.from.id;
  
  if (userId === OWNER_ID) return next();

  const db = readDB();
  if (db.settings.maintenance === 'ON') {
    return ctx.reply('🛠 *BOT SEDANG MAINTENANCE*\n\nMohon maaf, bot sedang dalam perbaikan oleh admin. Silakan coba beberapa saat lagi.');
  }

  try {
    const chatMember = await ctx.telegram.getChatMember(CHANNEL_ID, userId);
    const isMember = ['creator', 'administrator', 'member'].includes(chatMember.status);
    if (!isMember) {
      return ctx.reply(
        '⚠️ *AKSES DITOLAK*\n\nKamu wajib bergabung ke saluran resmi kami terlebih dahulu sebelum menggunakan bot ini!',
        Markup.inlineKeyboard([
          [Markup.button.url('📢 Gabung Saluran', `https://t.me/${CHANNEL_USERNAME.replace('@', '')}`)],
          [Markup.button.callback('🔄 Saya Sudah Gabung', 'check_membership')]
        ])
      );
    }
  } catch (e) {}

  return next();
});

bot.action('check_membership', async (ctx) => {
  try {
    const userId = ctx.from.id;
    const chatMember = await ctx.telegram.getChatMember(CHANNEL_ID, userId);
    const isMember = ['creator', 'administrator', 'member'].includes(chatMember.status);
    
    if (isMember) {
      await ctx.answerCbQuery('✅ Terima kasih sudah bergabung!');
      await ctx.deleteMessage();
      return ctx.reply('🎉 Verifikasi berhasil! Silakan kirim /start untuk menampilkan menu.');
    } else {
      await ctx.answerCbQuery('❌ Kamu belum bergabung ke saluran!', { show_alert: true });
    }
  } catch (err) {
    await ctx.answerCbQuery('Terjadi kesalahan saat mengecek status membership.', { show_alert: true });
  }
});

// Helper: Ambil / Buat User di JSON
function getOrCreateUser(telegramUser) {
  const userIdStr = telegramUser.id.toString();
  
  if (telegramUser.id === OWNER_ID) {
    return {
      userId: userIdStr,
      username: telegramUser.username || telegramUser.first_name,
      credit: 999999999,
      lastReset: 'OWNER_UNLIMITED'
    };
  }

  const db = readDB();
  const today = new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
  
  if (!db.users[userIdStr]) {
    db.users[userIdStr] = {
      userId: userIdStr,
      username: telegramUser.username || telegramUser.first_name,
      credit: 5,
      lastReset: today
    };
    writeDB(db);
  } else if (db.users[userIdStr].lastReset !== today) {
    db.users[userIdStr].credit = Math.max(db.users[userIdStr].credit, 0) + 5;
    db.users[userIdStr].lastReset = today;
    writeDB(db);
  }
  return db.users[userIdStr];
}

// Perintah /start (Menu Utama)
bot.start(async (ctx) => {
  const user = getOrCreateUser(ctx.from);
  
  const menuText = 
    `┏━━━ 🤖 *CEK MLBB BOT* ━━━┓\n` +
    `┃\n` +
    `┣ 👋 Halo, *${escapeMd(ctx.from.first_name)}*!\n` +
    `┣ 📊 *Sisa Credit Anda:* \`${user.credit === 999999999 ? 'UNLIMITED (Owner)' : user.credit + ' Credit'}\`\n` +
    `┃\n` +
    `┣ ✨ Silakan gunakan tombol interaktif di bawah ini untuk mulai mengecek akun Mobile Legends dengan cepat & akurat.\n` +
    `┃\n` +
    `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `WM BY MLBB CHECKER BOT`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('🔍 Lookup Profil', 'menu_lookup'), Markup.button.callback('🔗 Cek Bind', 'menu_bind')],
    [Markup.button.callback('📅 Cek Creation', 'menu_creation'), Markup.button.callback('🔎 Cari Nickname', 'menu_find')],
    [Markup.button.callback('📱 Checker Device ID', 'menu_device_main')],
    [Markup.button.callback('🚫 Cek Ban', 'menu_ban')],
    [Markup.button.callback('💳 Top Up Credit', 'menu_topup'), Markup.button.callback('👤 Akun & Credit Saya', 'menu_account')],
    [Markup.button.url('📞 Hubungi Owner', `https://t.me/${OWNER_CONTACT.replace('@', '')}`)]
  ]);

  await ctx.replyWithPhoto(BANNER_URL, { caption: menuText, parse_mode: 'Markdown', ...keyboard });
});

// Menu Panduan & Akun
bot.action('menu_lookup', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`🔍 *PANDUAN LOOKUP PROFIL*\n\n📌 *Format:*\n\`/lookup [role_id] [zone_id]\`\n\n💡 *Contoh:*\n\`/lookup 43044442 5205\``, { parse_mode: 'Markdown' });
});
bot.action('menu_bind', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`🔗 *PANDUAN CEK BIND*\n\n📌 *Format:*\n\`/bind [role_id] [zone_id]\`\n\n💡 *Contoh:*\n\`/bind 43044442 5205\``, { parse_mode: 'Markdown' });
});
bot.action('menu_creation', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`📅 *PANDUAN CEK CREATION*\n\n📌 *Format:*\n\`/creation [role_id] [zone_id]\`\n\n💡 *Contoh:*\n\`/creation 43044442 5205\``, { parse_mode: 'Markdown' });
});
bot.action('menu_find', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`🔎 *PANDUAN CARI NICKNAME*\n\n📌 *Format:*\n\`/find [nickname]\`\n\n💡 *Contoh:*\n\`/find Manzzy\``, { parse_mode: 'Markdown' });
});
bot.action('menu_ban', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(`🚫 *PANDUAN CEK BAN*\n\n📌 *Format:*\n\`Pake yang device id ya\``, { parse_mode: 'Markdown' });
});

// Menu Checker Device ID Utama
bot.action('menu_device_main', async (ctx) => {
  await ctx.answerCbQuery();
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('🔍 Cek Valid Device (2 Credit)', 'dev_mode_valid')],
    [Markup.button.callback('🚫 Cek Ban Device (2 Credit)', 'dev_mode_ban')],
    [Markup.button.callback('📋 Full Info Device (6 Credit)', 'dev_mode_info')],
    [Markup.button.callback('🔙 Kembali ke Menu Utama', 'back_to_start')]
  ]);

  const captionText = 
    `┏━━━ 📱 *CHECKER VIA DEVICE ID* ━━━┓\n` +
    `┃\n` +
    `┣ Silakan pilih mode pengecekan Device ID di bawah ini:\n` +
    `┃\n` +
    `┣ • Cek Valid (Biaya: 2 Credit)\n` +
    `┣ • Cek Ban (Biaya: 2 Credit)\n` +
    `┣ • Full Info (Biaya: 6 Credit)\n` +
    `┃\n` +
    `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `WM BY MLBB CHECKER BOT`;

  try {
    await ctx.editMessageCaption(captionText, { parse_mode: 'Markdown', ...keyboard });
  } catch (e) {
    await ctx.deleteMessage().catch(() => {});
    await ctx.replyWithPhoto(BANNER_URL, { caption: captionText, parse_mode: 'Markdown', ...keyboard });
  }
});

bot.action('menu_account', async (ctx) => {
  await ctx.answerCbQuery();
  const user = getOrCreateUser(ctx.from);
  await ctx.reply(
    `┏━━━ 👤 *INFORMASI AKUN ANDA* ━━━┓\n` +
    `┃\n` +
    `┣ 🆔 User ID: \`${user.userId}\`\n` +
    `┣ 👤 Nama: ${escapeMd(user.username)}\n` +
    `┣ 📊 Sisa Credit: *${user.credit === 999999999 ? 'UNLIMITED (Owner)' : user.credit + ' Credit'}*\n` +
    `┣ 🔄 Reset Terakhir: ${user.lastReset}\n` +
    `┃\n` +
    `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `💡 _Jika credit harian Anda habis, silakan lakukan top up melalui menu Top Up Credit agar bisa terus menggunakan bot!_`,
    { parse_mode: 'Markdown' }
  );
});

// Daftar Paket Top Up (Patokan 1.000 credit = Rp 35.000)
const packages = {
  buy_500: { credit: 500, price: 17500, name: '500 Credit MLBB' },
  buy_1000: { credit: 1000, price: 35000, name: '1.000 Credit MLBB' },
  buy_2000: { credit: 2000, price: 70000, name: '2.000 Credit MLBB' },
  buy_3000: { credit: 3250, price: 105000, name: '3.000 + 250 Bonus Credit MLBB' },
  buy_5000: { credit: 5450, price: 175000, name: '5.000 + 450 Bonus Credit MLBB' }
};

bot.action('menu_topup', async (ctx) => {
  await ctx.answerCbQuery();
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('💎 500 Credit = Rp 17.500', 'buy_500')],
    [Markup.button.callback('💎 1.000 Credit = Rp 35.000', 'buy_1000')],
    [Markup.button.callback('💎 2.000 Credit = Rp 70.000', 'buy_2000')],
    [Markup.button.callback('💎 3.000 Credit (+250 Bonus) = Rp 105.000', 'buy_3000')],
    [Markup.button.callback('💎 5.000 Credit (+450 Bonus) = Rp 175.000', 'buy_5000')],
    [Markup.button.callback('🔙 Kembali ke Menu Utama', 'back_to_start')]
  ]);

  const captionText = 
    `┏━━━ 💳 *MENU TOP UP CREDIT* ━━━┓\n` +
    `┃\n` +
    `┣ Silakan pilih paket penambahan credit di bawah ini:\n` +
    `┃\n` +
    `┣ • 500 Credit = Rp 17.500\n` +
    `┣ • 1.000 Credit = Rp 35.000\n` +
    `┣ • 2.000 Credit = Rp 70.000\n` +
    `┣ • 3.000 Credit (+250 Bonus) = Rp 105.000\n` +
    `┣ • 5.000 Credit (+450 Bonus) = Rp 175.000\n` +
    `┃\n` +
    `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `WM BY MLBB CHECKER BOT`;

  try {
    await ctx.editMessageCaption(captionText, { parse_mode: 'Markdown', ...keyboard });
  } catch (e) {
    await ctx.deleteMessage().catch(() => {});
    await ctx.replyWithPhoto(BANNER_URL, { caption: captionText, parse_mode: 'Markdown', ...keyboard });
  }
});

bot.action('back_to_start', async (ctx) => {
  await ctx.answerCbQuery();
  const user = getOrCreateUser(ctx.from);
  const menuText = 
    `┏━━━ 🤖 *CEK MLBB BOT* ━━━┓\n` +
    `┃\n` +
    `┣ 👋 Halo, *${escapeMd(ctx.from.first_name)}*!\n` +
    `┣ 📊 *Sisa Credit:* \`${user.credit === 999999999 ? 'UNLIMITED (Owner)' : user.credit + ' Credit'}\`\n` +
    `┃\n` +
    `┣ ✨ Silakan gunakan tombol interaktif di bawah ini untuk mulai mengecek akun Mobile Legends dengan cepat & akurat.\n` +
    `┃\n` +
    `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
    `WM BY MLBB CHECKER BOT`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('🔍 Lookup Profil', 'menu_lookup'), Markup.button.callback('🔗 Cek Bind', 'menu_bind')],
    [Markup.button.callback('📅 Cek Creation', 'menu_creation'), Markup.button.callback('🔎 Cari Nickname', 'menu_find')],
    [Markup.button.callback('📱 Checker Device ID', 'menu_device_main')],
    [Markup.button.callback('🚫 Cek Ban', 'menu_ban')],
    [Markup.button.callback('💳 Top Up Credit', 'menu_topup'), Markup.button.callback('👤 Akun & Credit Saya', 'menu_account')],
    [Markup.button.url('📞 Hubungi Owner', `https://t.me/${OWNER_CONTACT.replace('@', '')}`)]
  ]);

  try {
    await ctx.editMessageMedia({ type: 'photo', media: BANNER_URL, caption: menuText, parse_mode: 'Markdown' }, { ...keyboard });
  } catch (e) {
    await ctx.deleteMessage().catch(() => {});
    await ctx.replyWithPhoto(BANNER_URL, { caption: menuText, parse_mode: 'Markdown', ...keyboard });
  }
});

// Proses Pembelian Paket Manual
for (const [actionKey, pkg] of Object.entries(packages)) {
  bot.action(actionKey, async (ctx) => {
    await ctx.answerCbQuery('Memuat QRIS Pembayaran...');
    waitingProof.set(ctx.from.id, pkg);

    const captionQR = 
      `┏━━━ 💳 *PEMBAYARAN QRIS MANUAL* ━━━┓\n` +
      `┃\n` +
      `┣ 📦 Paket: *${pkg.name}*\n` +
      `┣ 💵 Total Bayar: *Rp ${pkg.price.toLocaleString('id-ID')}*\n` +
      `┃\n` +
      `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `📱 *Silakan scan QRIS di atas untuk melakukan pembayaran.*\n` +
      `📤 *Setelah membayar, KIRIMKAN FOTO BUKTI TRANSAKSI (Screenshot) ke chat ini agar bisa dikonfirmasi oleh Owner!*`;

    await ctx.replyWithPhoto(QRIS_IMAGE_URL, { caption: captionQR, parse_mode: 'Markdown' });
  });
}

// Handler Tombol Checker Device ID (Menyiapkan State Input Teks Device ID)
bot.action(/^dev_mode_(valid|ban|info)$/, async (ctx) => {
  const mode = ctx.match[1];
  await ctx.answerCbQuery();
  
  waitingDeviceInput.set(ctx.from.id, mode);
  
  const modeNames = { valid: 'Valid Device', ban: 'Ban Device', info: 'Full Info Device' };
  const cost = (mode === 'info') ? 6 : 2;

  await ctx.reply(
    `📱 *CHECKER VIA DEVICE ID (${modeNames[mode]})*\n\n` +
    `⚠️ Biaya pengecekan: *${cost} Credit*\n\n` +
    `Silakan kirimkan **Device ID** akun yang ingin dicek pada chat selanjutnya (Contoh: \`and_xxxx\`):`,
    { parse_mode: 'Markdown' }
  );
});

// Handler untuk Menerima Foto Bukti TF atau Input Teks Device ID
bot.on('message', async (ctx) => {
  const userId = ctx.from.id;

  // 1. Jika user sedang kirim foto bukti pembayaran
  if (ctx.message.photo && waitingProof.has(userId)) {
    const pkg = waitingProof.get(userId);
    waitingProof.delete(userId);

    const photo = ctx.message.photo[ctx.message.photo.length - 1];
    const fileId = photo.file_id;
    const orderId = `INV${Date.now()}`;

    const db = readDB();
    db.transactions[orderId] = {
      orderId,
      userId: userId.toString(),
      userName: ctx.from.first_name,
      packageName: pkg.name,
      creditAdded: pkg.credit,
      status: 'PENDING'
    };
    writeDB(db);

    const ownerCaption = 
      `🔔 *ADA TRANSAKSI MASUK (PENDING)*\n\n` +
      `👤 Pembeli: ${escapeMd(ctx.from.first_name)} (\`${userId}\`)\n` +
      `📦 Paket: ${pkg.name}\n` +
      `💰 Harga: Rp ${pkg.price.toLocaleString('id-ID')}\n` +
      `🆔 Order ID: \`${orderId}\`\n\n` +
      `_Silakan periksa bukti transfer di atas. Klik tombol ACC di bawah jika pembayaran sah!_`;

    const ownerKeyboard = Markup.inlineKeyboard([
      [Markup.button.callback(`✅ ACC (${orderId})`, `acc_${orderId}`)]
    ]);

    await ctx.telegram.sendPhoto(OWNER_ID, fileId, {
      caption: ownerCaption,
      parse_mode: 'Markdown',
      ...ownerKeyboard
    });

    return ctx.reply('✅ *Bukti transaksi berhasil dikirim!* \n\nMohon tunggu sebentar, Owner akan segera memeriksa dan mengkonfirmasi pembayaran Anda.');
  }

  // 2. Jika user sedang kirim teks Device ID untuk checker
  if (ctx.message.text && waitingDeviceInput.has(userId)) {
    const mode = waitingDeviceInput.get(userId);
    waitingDeviceInput.delete(userId);

    const deviceId = ctx.message.text.trim();
    const cost = (mode === 'info') ? 6 : 2;

    const user = getOrCreateUser(ctx.from);
    if (user.credit !== 999999999 && user.credit < cost) {
      return ctx.reply(`❌ *Credit Tidak Cukup!*\n\nPengecekan mode *${mode}* memerlukan *${cost} Credit*, sedangkan sisa credit Anda adalah *${user.credit} Credit*. Silakan top up terlebih dahulu!`, { parse_mode: 'Markdown' });
    }

    await ctx.reply(`⏳ Sedang memproses Device ID: \`${deviceId}\`...`, { parse_mode: 'Markdown' });

    try {
      const resData = await doDeviceCheck(deviceId, mode);

      // Potong credit user (Kecuali Owner)
      if (ctx.from.id !== OWNER_ID) {
        const db = readDB();
        if (db.users[ctx.from.id.toString()]) {
          db.users[ctx.from.id.toString()].credit -= cost;
          writeDB(db);
          user.credit = db.users[ctx.from.id.toString()].credit;
        }
      }

      let formattedResult = '';
      const SEP = '━━━━━━━━━━━━━━━━━━━━';

      if (mode === 'valid') {
        formattedResult = 
          `📱 *HASIL CEK VALID DEVICE ID*\n${SEP}\n` +
          `🆔 *Device ID:* \`${resData.device_id}\`\n` +
          `👤 *Account ID:* \`${resData.account_id}\` (${resData.zone_id})\n` +
          `🌍 *Country:* ${resData.country}\n` +
          `📅 *Created:* ${resData.created}\n` +
          `⚡ *Result:* ${resData.result}\n${SEP}`;
      } else if (mode === 'ban') {
        formattedResult = 
          `🚫 *HASIL CEK BAN DEVICE ID*\n${SEP}\n` +
          `🆔 *Device ID:* \`${resData.device_id}\`\n` +
          `👤 *Account ID:* \`${resData.account_id}\` (${resData.zone_id})\n` +
          `🌍 *Country:* ${resData.country}\n` +
          `⚡ *Result:* ${resData.result}\n` +
          `🔒 *Ban Status:* ${resData.ban ?? 'Aman / Tidak Banned'}\n${SEP}`;
      } else if (mode === 'info') {
        formattedResult = 
          `📋 *FULL INFO DEVICE ID*\n${SEP}\n` +
          `🆔 *Device ID:* \`${resData.device_id}\`\n` +
          `👤 *UID / Account ID:* \`${resData.account_id}\` (${resData.zone_id})\n` +
          `🏷 *Name:* ${resData.name ?? 'N/A'}\n` +
          `💿 *Level:* ${resData.level}\n` +
          `🌍 *Country:* ${resData.country}\n` +
          `📅 *Created:* ${resData.created}\n` +
          `🔗 *Bind Info:* ${resData.bind_info}\n` +
          `💰 *BP / Diamond / Ticket:* ${resData.battlepoints} / ${resData.diamonds} / ${resData.tickets}\n` +
          `📱 *Device Count:* ${resData.device_count}\n${SEP}`;
      }

      const finalOutput = 
        `${formattedResult}\n` +
        `┣ 💡 Sisa Credit: *${user.credit === 999999999 ? 'UNLIMITED (Owner)' : user.credit + ' Credit'}*\n` +
        `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
        `WM BY MLBB CHECKER BOT`;

      return ctx.reply(finalOutput, { parse_mode: 'Markdown' });

    } catch (err) {
      return ctx.reply(`❌ *Gagal Checker Device ID:* ${err.message}`, { parse_mode: 'Markdown' });
    }
  }
});

// Handler saat Owner Mengklik Tombol ACC Transaksi
bot.action(/^acc_(.+)$/, async (ctx) => {
  if (ctx.from.id !== OWNER_ID) {
    return ctx.answerCbQuery('Akses ditolak!', { show_alert: true });
  }

  const orderId = ctx.match[1];
  const db = readDB();
  const trx = db.transactions[orderId];

  if (!trx || trx.status === 'SUCCESS') {
    return ctx.answerCbQuery('Transaksi tidak ditemukan atau sudah di-ACC sebelumnya!', { show_alert: true });
  }

  trx.status = 'SUCCESS';
  
  if (!db.users[trx.userId]) {
    db.users[trx.userId] = {
      userId: trx.userId,
      username: trx.userName,
      credit: trx.creditAdded,
      lastReset: new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' })
    };
  } else {
    db.users[trx.userId].credit += trx.creditAdded;
  }
  writeDB(db);

  await ctx.answerCbQuery(`Transaksi ${orderId} berhasil di-ACC!`);
  await ctx.editMessageCaption(`✅ *TRANSAKSI BERHASIL DI-ACC*\n\n🆔 Order ID: \`${orderId}\`\n👤 User ID: \`${trx.userId}\`\n📦 Paket: ${trx.packageName}\n✨ Status: COMPLETED`, { parse_mode: 'Markdown' });

  try {
    await bot.telegram.sendMessage(
      trx.userId,
      `✅ *PEMBAYARAN DIKONFIRMASI OWNER!* 🎉\n\n` +
      `📦 Paket: *${trx.packageName}*\n` +
      `➕ Credit Ditambahkan: *+${trx.creditAdded.toLocaleString('id-ID')}*\n` +
      `📊 Total Credit Anda Sekarang: *${db.users[trx.userId].credit.toLocaleString('id-ID')} Credit*`,
      { parse_mode: 'Markdown' }
    );
  } catch (e) {}

  try {
    await bot.telegram.sendMessage(
      CHANNEL_ID,
      `🎉 *TRANSAKSI SUKSES*\n\n` +
      `🆔 Order ID: \`${orderId}\`\n` +
      `👤 User: ${escapeMd(trx.userName)}\n` +
      `📦 Paket: ${trx.packageName}\n` +
      `✨ Status: COMPLETED`,
      { parse_mode: 'Markdown' }
    );
  } catch (e) {}
});

// Fitur Utama Eksekusi (Cek MLBB Standar)
async function executeFeature(ctx, commandType) {
  const user = getOrCreateUser(ctx.from);

  if (user.credit <= 0) {
    return ctx.replyWithPhoto(BANNER_URL, {
      caption: `❌ *CREDIT ANDA HABIS*\n\n` +
      `Credit harian gratis Anda sudah habis (0).\n` +
      `💡 _Sangat disarankan untuk membeli credit tambahan melalui menu Top Up Credit!_`,
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([[Markup.button.callback('💳 Beli Credit Sekarang', 'menu_topup')]])
    });
  }

  const args = ctx.message.text.split(' ').slice(1);
  if (commandType === 'find' && args.length < 1) return ctx.reply('⚠️ *Format salah!*\nContoh: `/find [nickname]`', { parse_mode: 'Markdown' });
  if (commandType !== 'find' && args.length < 2) return ctx.reply(`⚠️ *Format salah!*\nContoh: \`/${commandType} [role_id] [zone_id]\``, { parse_mode: 'Markdown' });

  await ctx.reply('⏳ Sedang memproses data dari server MLBB...');

  try {
    let rawResult = '';
    let titleHeader = '';

    if (commandType === 'lookup') {
      rawResult = await doLookup(args[0], args[1]);
      titleHeader = '🔍 HASIL LOOKUP PROFIL';
    } else if (commandType === 'bind') {
      rawResult = await doBind(args[0], args[1]);
      titleHeader = '🔗 HASIL CEK BIND AKUN';
    } else if (commandType === 'creation') {
      rawResult = await doCreation(args[0], args[1]);
      titleHeader = '📅 HASIL CEK CREATION DATE';
    } else if (commandType === 'find') {
      rawResult = await doFind(args.join(' '));
      titleHeader = '🔎 HASIL PENCARIAN NICKNAME';
    } else if (commandType === 'ban') {
      rawResult = await doBanV1(args[0], args[1]);
      titleHeader = '🚫 HASIL CEK BAN AKUN';
    }

    if (ctx.from.id !== OWNER_ID) {
      const db = readDB();
      if (db.users[ctx.from.id.toString()]) {
        db.users[ctx.from.id.toString()].credit -= 1;
        writeDB(db);
        user.credit = db.users[ctx.from.id.toString()].credit;
      }
    }

    const formattedOutput = 
      `┏━━━ *${titleHeader}* ━━━┓\n` +
      `┃\n` +
      `${rawResult}\n` +
      `┃\n` +
      `┣ 💡 Sisa Credit: *${user.credit === 999999999 ? 'UNLIMITED (Owner)' : user.credit + ' credit'}*\n` +
      `┗━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `WM BY MLBB CHECKER BOT`;

    await ctx.reply(formattedOutput, { parse_mode: 'Markdown' });

  } catch (err) {
    let errorMsg = err.message;
    if (commandType === 'bind') {
      errorMsg = `Sistem API pusat menolak pengecekan bind akun ini. Pastikan ID valid atau coba lagi nanti. (${err.message})`;
    }
    await ctx.reply(`❌ *Terjadi Kesalahan:* ${errorMsg}`, { parse_mode: 'Markdown' });
  }
}

bot.command('lookup', (ctx) => executeFeature(ctx, 'lookup'));
bot.command('bind', (ctx) => executeFeature(ctx, 'bind'));
bot.command('cekbind', (ctx) => executeFeature(ctx, 'bind'));
bot.command('creation', (ctx) => executeFeature(ctx, 'creation'));
bot.command('find', (ctx) => executeFeature(ctx, 'find'));
bot.command('cariid', (ctx) => executeFeature(ctx, 'find'));
bot.command('ban', (ctx) => executeFeature(ctx, 'ban'));

// Perintah Shortcut Device ID via text
bot.command('valid', async (ctx) => {
  waitingDeviceInput.set(ctx.from.id, 'valid');
  await ctx.reply('📱 Kirimkan **Device ID** Anda untuk dicek (Mode: Valid - Biaya: 2 Credit):', { parse_mode: 'Markdown' });
});

bot.command('cekban', async (ctx) => {
  waitingDeviceInput.set(ctx.from.id, 'ban');
  await ctx.reply('🚫 Kirimkan **Device ID** Anda untuk dicek (Mode: Ban - Biaya: 2 Credit):', { parse_mode: 'Markdown' });
});

bot.command('fullinfo', async (ctx) => {
  waitingDeviceInput.set(ctx.from.id, 'info');
  await ctx.reply('📋 Kirimkan **Device ID** Anda untuk dicek (Mode: Full Info - Biaya: 6 Credit):', { parse_mode: 'Markdown' });
});
// ==========================================
// ADMIN PANEL & FITUR OWNER
// ==========================================
bot.command('addcredit', async (ctx) => {
  if (ctx.from.id !== OWNER_ID) return ctx.reply('❌ Perintah ini khusus untuk Owner bot.');

  const args = ctx.message.text.split(' ').slice(1);
  const targetUserId = args[0];
  const jumlahCredit = parseInt(args[1]);

  if (!targetUserId || isNaN(jumlahCredit)) return ctx.reply(`⚠️ *Format Salah!*\n\nContoh: \`/addcredit 123456789 1000\``, { parse_mode: 'Markdown' });

  const db = readDB();
  if (!db.users[targetUserId]) {
    db.users[targetUserId] = {
      userId: targetUserId,
      username: 'User Manual',
      credit: jumlahCredit,
      lastReset: new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' })
    };
  } else {
    db.users[targetUserId].credit += jumlahCredit;
  }
  writeDB(db);

  await ctx.reply(`✅ *BERHASIL MENAMBAH CREDIT*\n\n🆔 Target ID: \`${targetUserId}\`\n➕ Credit Ditambah: *${jumlahCredit}*\n📊 Total: *${db.users[targetUserId].credit}*`, { parse_mode: 'Markdown' });
});

bot.command(['broadcast', 'bc'], async (ctx) => {
  if (ctx.from.id !== OWNER_ID) return;
  const messageText = ctx.message.text.split(' ').slice(1).join(' ');
  if (!messageText) return ctx.reply('⚠️ Masukkan teks broadcast.\nContoh: `/bc Halo semua ada update terbaru!`');

  const db = readDB();
  const allUsers = Object.keys(db.users);
  let successCount = 0;
  await ctx.reply(`⏳ Memulai broadcast ke ${allUsers.length} pengguna...`);

  for (const uid of allUsers) {
    try {
      await ctx.telegram.sendMessage(uid, `📢 *PENGUMUMAN BROADCAST*\n\n${messageText}`, { parse_mode: 'Markdown' });
      successCount++;
    } catch (e) {}
  }
  await ctx.reply(`✅ Broadcast selesai terkirim ke ${successCount} pengguna.`);
});

bot.command('admin', async (ctx) => {
  if (ctx.from.id !== OWNER_ID) return ctx.reply('❌ Perintah ini khusus untuk Owner bot.');
  const db = readDB();
  const currentMaint = db.settings.maintenance || 'OFF';

  const adminText = 
    `👑 *ADMIN CONTROL PANEL*\n\n` +
    `🛠 Status Maintenance: *${currentMaint}*\n` +
    `💾 Database Mode: *Lokal JSON (database.json)*\n\n` +
    `Pilih opsi pengaturan di bawah:`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback(currentMaint === 'ON' ? '🟢 Matikan Maintenance' : '🔴 Nyalakan Maintenance', 'toggle_maint')]
  ]);
  await ctx.reply(adminText, { parse_mode: 'Markdown', ...keyboard });
});

bot.action('toggle_maint', async (ctx) => {
  if (ctx.from.id !== OWNER_ID) return;
  const db = readDB();
  db.settings.maintenance = db.settings.maintenance === 'ON' ? 'OFF' : 'ON';
  writeDB(db);

  await ctx.answerCbQuery(`Maintenance diubah menjadi ${db.settings.maintenance}`);
  await ctx.editMessageText(`👑 *ADMIN CONTROL PANEL*\n\n🛠 Status Maintenance: *${db.settings.maintenance}*`, { parse_mode: 'Markdown' });
});

// Anti-Crash Handler
process.on('uncaughtException', (err) => console.error('Caught exception:', err));
process.on('unhandledRejection', (reason, promise) => console.error('Unhandled Rejection at:', promise, 'reason:', reason));

// Jalankan Bot Telegram
bot.launch().then(() => console.log('🤖 Bot Telegram berhasil dijalankan dengan Fitur Device ID & Local JSON Database!'));
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));