
const CLIENT_ID = "3phq7g0vq6r8uqbjkiq1efh";

const COGNITO =
  "https://us-east-1ybyvfsxhi.auth.us-east-1.amazoncognito.com";

const REDIRECT_URI =
  "https://main.d1ysuxig16hson.amplifyapp.com/";

const API_URL =
  "https://s0tknlo1i5.execute-api.us-east-1.amazonaws.com/default/expenses";

// Elements
const loginButton = document.getElementById("cognito-login");
const logoutButton = document.getElementById("logout-button");
const statusText = document.getElementById("auth-status");
const expenseSection = document.getElementById("expense-section");
const expenseForm = document.getElementById("expense-form");
const expenseMessage = document.getElementById("expense-message");
const results = document.getElementById("expense-results");

const money = (value) => {
  return "$" + value.toFixed(2);
};

// Base64 URL encoding
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
}

// Start Cognito login using PKCE
async function startLogin() {
  const verifier = base64url(
    crypto.getRandomValues(new Uint8Array(32))
  );

  const state = base64url(
    crypto.getRandomValues(new Uint8Array(16))
  );

  sessionStorage.setItem("sw_verifier", verifier);
  sessionStorage.setItem("sw_state", state);

  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );

  const url = new URL(COGNITO + "/oauth2/authorize");

  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: "openid",
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: "S256",
    state: state
  });

  window.location.assign(url.toString());
}

// Complete Cognito login
async function completeLogin() {
  const params = new URLSearchParams(window.location.search);

  if (params.has("error")) {
    throw new Error("Cognito login failed.");
  }

  const code = params.get("code");

  if (!code) {
    return;
  }

  const verifier = sessionStorage.getItem("sw_verifier");
  const savedState = sessionStorage.getItem("sw_state");

  if (
    !verifier ||
    !savedState ||
    params.get("state") !== savedState
  ) {
    throw new Error("Login verification failed.");
  }

  const response = await fetch(COGNITO + "/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code: code,
      code_verifier: verifier
    })
  });

  if (!response.ok) {
    throw new Error("Could not complete login.");
  }

  const tokens = await response.json();

  sessionStorage.setItem(
    "sw_access_token",
    tokens.access_token
  );

  sessionStorage.removeItem("sw_verifier");
  sessionStorage.removeItem("sw_state");

  window.history.replaceState(
    {},
    "",
    REDIRECT_URI
  );
}

// Get saved token
function getToken() {
  return sessionStorage.getItem("sw_access_token");
}

// Load all financial records and calculate totals
async function checkExpenses() {
  const token = getToken();

  if (!token) {
    statusText.textContent =
      "Sign in to access your financial dashboard.";
    expenseSection.hidden = true;
    logoutButton.hidden = true;
    loginButton.hidden = false;
    return;
  }

  const response = await fetch(API_URL, {
    headers: {
      Authorization: "Bearer " + token
    }
  });

  if (response.status === 401 || response.status === 403) {
    sessionStorage.removeItem("sw_access_token");
    throw new Error("Your session expired. Please sign in again.");
  }

  if (!response.ok) {
    throw new Error(
      "Could not load records. Status: " + response.status
    );
  }

  const data = await response.json();
  const records = data.expenses || [];

  let income = 0;
  let expenses = 0;
  let debt = 0;

  records.forEach((record) => {
    const amount = Number(record.amount);

    if (!Number.isFinite(amount)) {
      return;
    }

    if (record.type === "income") {
      income += amount;
    } else if (record.type === "debt") {
      debt += amount;
    } else {
      // Older Milestone 2 records count as expenses.
      expenses += amount;
    }
  });

  document.getElementById("total-income").textContent =
    money(income);

  document.getElementById("total-expenses").textContent =
    money(expenses);

  document.getElementById("total-debt").textContent =
    money(debt);

  document.getElementById("remaining-balance").textContent =
    money(income - expenses);


const debtStatus = document.getElementById("debt-status");
const debtTips = document.getElementById("debt-tips");

debtTips.replaceChildren();

const debtRatio = income > 0
  ? debt / income
  : (debt > 0 ? Infinity : 0);

let tips = [];

if (debt === 0) {
  debtStatus.textContent = "No outstanding debt recorded.";
  tips.push("Continue tracking your expenses and building savings.");
} else if (debtRatio >= 0.5) {
  debtStatus.textContent =
    "High debt detected based on your recorded income.";

  tips.push(
    "Review nonessential spending, such as shopping and dining out.",
    "Consider creating a monthly repayment budget.",
    "Prioritize high-interest debt when choosing repayment options.",
    "Avoid taking on unnecessary additional debt."
  );
} else {
  debtStatus.textContent =
    "Your recorded debt is below the high-debt threshold.";

  tips.push(
    "Continue making regular debt payments.",
    "Track your expenses to identify possible savings."
  );
}

if (expenses > income && income > 0) {
  tips.push(
    "Your recorded expenses exceed your income. Review your budget."
  );
}

tips.forEach(tip => {
  const item = document.createElement("li");
  item.textContent = tip;
  debtTips.appendChild(item);
});


  statusText.textContent =
    "Logged in successfully! Records found: " +
    records.length;

  expenseSection.hidden = false;
  loginButton.hidden = true;
  logoutButton.hidden = false;
}

// Save income, expense, or debt
async function saveRecord(event) {
  event.preventDefault();

  const token = getToken();

  if (!token) {
    expenseMessage.textContent =
      "Please sign in first.";
    return;
  }

  const record = {
    type: document.getElementById("record-type").value,
    amount: document.getElementById("expense-amount").value,
    category: document.getElementById("expense-category").value,
    date: document.getElementById("expense-date").value,
    description: document.getElementById("expense-description").value
  };

  const saveButton = expenseForm.querySelector(
    'button[type="submit"]'
  );

  saveButton.disabled = true;

  try {
    expenseMessage.textContent = "Saving record...";

    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(record)
    });

    if (!response.ok) {
      throw new Error(
        "Save failed. Status: " + response.status
      );
    }

    expenseMessage.textContent =
      "Financial record saved successfully!";

    expenseForm.reset();

    document.getElementById("expense-date").value =
      getLocalDate();

    await checkExpenses();
    await searchExpenses();

  } catch (error) {
    expenseMessage.textContent = error.message;
  } finally {
    saveButton.disabled = false;
  }
}

// Search financial records by category
async function searchExpenses() {
  const token = getToken();

  if (!token) {
    throw new Error("Please sign in first.");
  }

  const category = document.getElementById(
    "expense-search-category"
  ).value;

  const url = new URL(API_URL);

  if (category) {
    url.searchParams.set("category", category);
  }

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: "Bearer " + token
    }
  });

  if (!response.ok) {
    throw new Error(
      "Search failed. Status: " + response.status
    );
  }

  const data = await response.json();
  const records = data.expenses || [];

  results.replaceChildren();

  if (records.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No financial records found.";
    results.appendChild(item);
    return;
  }

  records.forEach((record) => {
    const item = document.createElement("li");

    const type = record.type || "expense";
    const amount = Number(record.amount);

    item.textContent =
      `${record.date} | ${type.toUpperCase()} | ` +
      `${record.category} | ${money(amount)} | ` +
      `${record.description || ""}`;

    results.appendChild(item);
  });
}

// Local date for the date input
function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

// Log out locally and from Cognito
function logout() {
  sessionStorage.removeItem("sw_access_token");
  sessionStorage.removeItem("sw_verifier");
  sessionStorage.removeItem("sw_state");

  const url = new URL(COGNITO + "/logout");

  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    logout_uri: REDIRECT_URI
  });

  window.location.assign(url.toString());
}

// Event listeners
loginButton.addEventListener("click", startLogin);
logoutButton.addEventListener("click", logout);
expenseForm.addEventListener("submit", saveRecord);

document.getElementById("search-expenses")
  .addEventListener("click", async () => {
    try {
      await searchExpenses();
    } catch (error) {
      results.textContent = error.message;
    }
  });

// Initialize application
(async () => {
  try {
    document.getElementById("expense-date").value =
      getLocalDate();

    await completeLogin();
    await checkExpenses();

    if (getToken()) {
      await searchExpenses();
    }

  } catch (error) {
    statusText.textContent = error.message;

    expenseSection.hidden = true;
    loginButton.hidden = false;
    logoutButton.hidden = true;
  }
})();
