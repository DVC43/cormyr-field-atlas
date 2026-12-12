import {accountLabel, playerAccount} from './usernames.js';
import {supabaseUrl, publishableKey} from './config.js?v=cf51181';

const field = id => document.getElementById(id);
const verifyForm = field('verify-form');
const passwordForm = field('password-form');
const message = text => { field('status').textContent = text; };
const reset = new URLSearchParams(location.search).get('reset') === '1';
const codeType = reset ? 'recovery' : 'invite';
const storageKey = 'cormyr-atlas-player-' + codeType;
if (reset) {
  field('title').textContent = 'Reset your password';
  document.title = 'Password reset · Cormyr Field Atlas';
  field('switch-mode').textContent = 'Use a first-time invitation code';
  field('switch-mode').href = './invite.html';
}
let auth;

// Keep the invitation in this tab, separate from any atlas account already signed in.
function showCode(text = 'Enter your username and the ' + (reset ? 'reset' : 'invitation') + ' code your DM gave you.') {
  passwordForm.reset();
  passwordForm.hidden = true;
  field('account').textContent = '';
  verifyForm.hidden = false;
  message(text);
}

function showPassword(email) {
  verifyForm.reset();
  verifyForm.hidden = true;
  field('account').textContent = accountLabel(email);
  passwordForm.hidden = false;
  message('Code accepted. Choose your password.');
}

async function closeInvitation() {
  try {
    await auth.signOut({scope: 'local'});
  } finally {
    for (const suffix of ['', '-user', '-code-verifier']) {
      sessionStorage.removeItem(storageKey + suffix);
    }
  }
}

function busy(form, value) {
  for (const button of form.querySelectorAll('button')) button.disabled = value;
}

async function start() {
  const client = window.supabase.createClient(supabaseUrl, publishableKey, {
    auth: {
      storageKey,
      storage: window.sessionStorage,
      persistSession: true,
      detectSessionInUrl: false,
      autoRefreshToken: false,
    },
  });
  auth = client.auth;
  const {data, error} = await auth.getSession();
  if (!error && data.session?.user?.email) showPassword(data.session.user.email);
  else showCode();
}

verifyForm.addEventListener('submit', async event => {
  event.preventDefault();
  busy(verifyForm, true);
  try {
    const email = playerAccount(field('username').value);
    const {data, error} = await auth.verifyOtp({email, token: field('code').value.trim(), type: codeType});
    if (error) throw error;
    if (!data.session || data.user?.email?.toLowerCase() !== email) {
      await closeInvitation();
      throw new Error('The code could not be verified for this username.');
    }
    showPassword(data.user.email);
    field('password').focus();
  } catch (error) {
    message(error.message || 'Could not verify this code. Try again or contact your DM.');
  } finally {
    busy(verifyForm, false);
  }
});

passwordForm.addEventListener('submit', async event => {
  event.preventDefault();
  const password = field('password').value;
  if (password !== field('repeat-password').value) {
    message('The passwords do not match. Enter them again.');
    field('repeat-password').focus();
    return;
  }
  busy(passwordForm, true);
  try {
    const {error} = await auth.updateUser({password});
    if (error) throw error;
    passwordForm.reset();
    passwordForm.hidden = true;
    field('account').textContent = '';
    message('Password saved. Sign in to the atlas with your username and new password.');
    field('open-atlas').focus();
    // The password is saved even if the network drops while closing this setup session.
    await closeInvitation().catch(() => {});
  } catch (error) {
    message(error.message || 'Could not save the password. Try again in this tab.');
  } finally {
    busy(passwordForm, false);
  }
});

field('different').addEventListener('click', async () => {
  busy(passwordForm, true);
  try {
    await closeInvitation();
    showCode();
    field('username').focus();
  } catch {
    location.reload();
  } finally {
    busy(passwordForm, false);
  }
});

start().catch(() => message('Could not open the invitation form. Allow tab storage in your browser and reload this page.'));
