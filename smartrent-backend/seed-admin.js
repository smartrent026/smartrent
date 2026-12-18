require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const { validateStrongPassword } = require('./utils/passwordValidator');

async function createAdmin() {
  try {
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@smartrent.com';
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminPassword) {
      console.error('Error: ADMIN_PASSWORD environment variable is required.');
      process.exit(1);
    }

    const passwordCheck = validateStrongPassword(adminPassword);
    if (!passwordCheck.valid) {
      console.error(`Error: ${passwordCheck.message}`);
      process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI);

    let admin = await User.findOne({ email: adminEmail });

    if (admin) {
      admin.password = adminPassword;
      admin.role = 'admin';
      admin.isVerified = true;
      await admin.save();
      console.log(`Admin (${adminEmail}) updated successfully!`);
    } else {
      admin = await User.create({
        name: 'Super Admin',
        email: adminEmail,
        password: adminPassword,
        role: 'admin',
        isVerified: true
      });
      console.log(`Admin (${adminEmail}) created successfully!`);
    }

    process.exit();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

createAdmin();
