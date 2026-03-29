const { ipcRenderer } = require('electron');

let currentPlanData = null;

/* -------------------- INITIALIZATION -------------------- */
window.onload = () => {
  showScreen("disclaimerScreen");
  document.getElementById("educationMode").addEventListener('change', renderPlanValues);
  document.getElementById("docViewToggle").addEventListener('change', toggleViewMode);
  document.getElementById("caseInput").addEventListener('input', updateDocViewHTML);
};

/* -------------------- NAVIGATION -------------------- */
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.style.display = 'none');
  document.getElementById(screenId).style.display = 'block';
}

function showOptions() {
  showScreen("optionsScreen");
  const key = localStorage.getItem("gemini_key");
  if(key) document.getElementById("optionsApiKey").value = key;
}

function closeOptions() { showScreen("inputScreen"); }

function saveOptionsKey() {
  const key = document.getElementById("optionsApiKey").value;
  if (!key) return alert("Please enter a key");
  localStorage.setItem("gemini_key", key);
  alert("Key Saved!");
  closeOptions();
}

function saveApiKeyInitial() {
  const key = document.getElementById("apiKeyInput").value;
  if (!key) return alert("Enter key");
  localStorage.setItem("gemini_key", key);
  showScreen("inputScreen");
}

function acceptDisclaimer() {
  const savedKey = localStorage.getItem("gemini_key");
  if (savedKey) showScreen("inputScreen");
  else showScreen("apiScreen");
}

function backToInput() { showScreen("inputScreen"); }

/* -------------------- UTILS -------------------- */
function cleanText(text) {
  if (!text) return "";
  // Aggressively clean spaces before periods/commas
  return text.replace(/\s+\./g, ".").replace(/\s+\,/g, ",");
}

function capitalizeFirst(text) {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* -------------------- LOGIC: Rationale Extraction -------------------- */
function separateRationales(rawText, labelTitle = "Rationale") {
  if (!rawText) return { cleanText: "", rationalesHtml: "" };

  const rationalePattern = /\[Rationale:([\s\S]*?)\]/g;
  let rationales = [];
  
  // 1. Extract
  let match;
  while ((match = rationalePattern.exec(rawText)) !== null) {
    let content = match[1];
    
    // Linkify URLs
    content = content.replace(
      /(https?:\/\/[^\s<]+)/g, 
      '<a href="$1" target="_blank" style="color: #0056b3; text-decoration: underline;">$1</a>'
    );

    // Style Source separator
    if (content.includes("Source:")) {
      content = content.replace(
        /Source:/, 
        `<hr style="margin: 8px 0; border: 0; border-top: 1px solid #cce5ff;">
         <span style="font-size: 0.85em; color: #555;">Source:`
      );
      content += `</span>`;
    }

    rationales.push(content);
  }

  // 2. Clean Text for Clinician Mode
  let clean = rawText.replace(rationalePattern, "").trim();
  clean = clean.replace(/\s+$/, "").replace(/\n\n/g, "\n");
  clean = cleanText(clean);

  // 3. Build HTML block
  let rationalesHtml = "";
  if (rationales.length > 0) {
    rationalesHtml = `<div style="margin-top: 10px; padding-top: 5px; border-top: 1px dashed #ccc;">`;
    rationales.forEach(r => {
      rationalesHtml += `
        <div style="
          margin-top: 10px; 
          padding: 12px; 
          background-color: #f0f7ff; 
          border-radius: 4px; 
          border-left: 4px solid #0056b3;
          font-size: 0.95em; 
          color: #004085; 
          font-family: 'Segoe UI', sans-serif;
          line-height: 1.5;">
          <strong>${labelTitle}:</strong> ${r}
        </div>`;
    });
    rationalesHtml += `</div>`;
  }

  return { cleanText: clean, rationalesHtml: rationalesHtml };
}

/* -------------------- VIEW LOGIC -------------------- */
function toggleViewMode() {
  const isDocView = document.getElementById("docViewToggle").checked;
  document.getElementById("planContainer").style.display = isDocView ? "none" : "block";
  document.getElementById("docView").style.display = isDocView ? "block" : "none";
}

function renderPlanValues() {
  if (!currentPlanData) return;
  const isEdu = document.getElementById("educationMode").checked;

  // 1. Static Fields
  document.getElementById("summary").value = cleanText(currentPlanData.summary || "");
  document.getElementById("pmhx").value = cleanText(currentPlanData.pmhx || "");
  document.getElementById("mets").value = cleanText(currentPlanData.mets || "");
  document.getElementById("aneshx").value = cleanText(currentPlanData.aneshx || "");
  
  let medsText = cleanText(currentPlanData.meds || "");
  document.getElementById("meds").value = capitalizeFirst(medsText);

  document.getElementById("allergies").value = cleanText(currentPlanData.allergies || "");
  document.getElementById("asa_score").value = currentPlanData.asa_score || "";
  document.getElementById("exam").value = cleanText(currentPlanData.exam || "");
  document.getElementById("labs").value = cleanText(currentPlanData.labs || "");
  document.getElementById("diagnostics").value = cleanText(currentPlanData.diagnostics || "");

  // 2. Dynamic Fields
  const dynamicFields = [
    "pmhx", "mets", "aneshx", "allergies", "meds",
    "exam", "labs", "diagnostics",
    "anestheticType", "induction", "airway", "lines", "hemodynamics", "pain", "ponv", "special"
  ];
  
  dynamicFields.forEach(id => {
    let rawText = currentPlanData[id] || "";
    if (id === "meds") rawText = capitalizeFirst(rawText);

    if (!isEdu) {
      rawText = rawText.replace(/\[Rationale:[\s\S]*?\]/g, "").trim();
    }
    
    const el = document.getElementById(id);
    if(el) el.value = cleanText(rawText);
  });

  updateDocViewHTML();
}

function updateDocViewHTML() {
  const isEdu = document.getElementById("educationMode").checked;
  const getVal = (id) => currentPlanData[id] || ""; 
  const caseId = document.getElementById("caseInput").value || "";

  let html = `<div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.5; color: #333;">`;
  html += `<h2 style="text-align:center; border-bottom: 2px solid #333; padding-bottom: 10px;">ANESTHESIA PRE-OPERATIVE PLAN</h2>`;
  
  // --- RENDER SECTION HELPER ---
  const renderSection = (sectionTitle, items, rationaleLabel = "Rationale") => {
    let sectionHtml = `<hr style="border: 0; border-top: 1px solid #ccc; margin: 15px 0;">`;
    sectionHtml += `<h3>${sectionTitle}</h3>`;
    sectionHtml += `<ul style="list-style: none; padding: 0;">`;
    
    items.forEach(item => {
      let raw = item.val || ""; 
      let displayContent = "";
      
      const processed = separateRationales(raw, rationaleLabel);
      let textBody = processed.cleanText;

      if (item.label === "Diagnostics") {
        textBody = textBody.replace(/\n/g, '<br><br>');
      } else {
        textBody = textBody.replace(/\n/g, '<br>');
      }
      
      if (item.label === "Medications") textBody = capitalizeFirst(textBody);

      if (isEdu) {
        displayContent = `<div>${textBody}</div>${processed.rationalesHtml}`;
      } else {
        displayContent = `<div>${textBody}</div>`;
      }
      
      sectionHtml += `<li style="margin-bottom: 10px;">
        <strong style="text-transform: uppercase; font-size: 0.9em; color: #555;">${item.label}:</strong>
        <div style="margin-top:2px;">${displayContent}</div>
      </li>`;
    });
    
    sectionHtml += `</ul>`;
    return sectionHtml;
  };

  // 1. SUMMARY
  let summaryItems = [{ label: "Case", val: getVal('summary') }];
  if (caseId) html += `<div style="font-weight:bold; margin-bottom:10px; font-size:1.1em;">CASE: ${caseId}</div>`;
  html += renderSection("SUMMARY", summaryItems);

  // 2. HISTORY
  html += renderSection("HISTORY", [
    { label: "PMHx", val: getVal('pmhx') },
    { label: "Functional Status (METs)", val: `<span>${getVal('mets')}</span>` },
    { label: "Anesthesia Hx", val: getVal('aneshx') },
    { label: "Medications", val: getVal('meds') },
    { label: "Allergies", val: getVal('allergies') }
  ], "Considerations");

  // 3. EXAM & DIAGNOSTICS
  html += renderSection("EXAM & DIAGNOSTICS", [
    { label: "ASA Class", val: (currentPlanData.asa_score || "").toString() },
    { label: "Physical Exam", val: getVal('exam') },
    { label: "Labs", val: getVal('labs') },
    { label: "Diagnostics", val: getVal('diagnostics') }
  ], "Considerations");

  // 4. PLAN
  html += renderSection("ANESTHETIC PLAN", [
    { label: "Type", val: getVal('anestheticType') },
    { label: "Induction", val: getVal('induction') },
    { label: "Airway", val: getVal('airway') },
    { label: "Lines & Monitors", val: getVal('lines') },
    { label: "Hemodynamics", val: getVal('hemodynamics') },
    { label: "Pain", val: getVal('pain') },
    { label: "PONV", val: getVal('ponv') },
    { label: "Special", val: getVal('special') }
  ], "Rationale");

  html += `</div>`;
  document.getElementById("docView").innerHTML = html;
}

async function buildAndShowPlan() {
  const key = localStorage.getItem("gemini_key");
  const input = document.getElementById("bulkInput").value;

  if (!key || !input) return alert("Missing API Key or Patient Data");

  const btn = document.getElementById("generateBtn");
  btn.innerText = "⏳ Generating...";
  btn.disabled = true;

  try {
    const result = await ipcRenderer.invoke('generate-plan', { apiKey: key, userInput: input });
    currentPlanData = result;

    document.getElementById("docViewToggle").checked = true;
    document.getElementById("educationMode").checked = false; 
    
    toggleViewMode();
    renderPlanValues(); 

    showScreen("planScreen");
  } catch (err) {
    alert("Error: " + err.message);
  } finally {
    btn.innerText = "➜ Build & View Plan";
    btn.disabled = false;
  }
}

function copyPlan() {
  const docText = document.getElementById("docView").innerText;
  navigator.clipboard.writeText(docText);
  alert("Plan Copied!");
}