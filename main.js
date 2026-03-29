const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { GoogleGenerativeAI, SchemaType } = require("@google/generative-ai");

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  win.loadFile("index.html");

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(createWindow);

// --- GEMINI API HANDLER ---
ipcMain.handle("generate-plan", async (event, { apiKey, userInput }) => {
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const today = new Date().toLocaleDateString();

    const schema = {
      type: SchemaType.OBJECT,
      properties: {
        summary: { type: SchemaType.STRING },
        pmhx: { type: SchemaType.STRING },
        mets: { type: SchemaType.STRING },
        aneshx: { type: SchemaType.STRING },
        meds: { type: SchemaType.STRING },
        allergies: { type: SchemaType.STRING },
        asa_score: { type: SchemaType.NUMBER },
        exam: { type: SchemaType.STRING },
        labs: { type: SchemaType.STRING },
        diagnostics: { type: SchemaType.STRING },
        anestheticType: { type: SchemaType.STRING },
        induction: { type: SchemaType.STRING },
        airway: { type: SchemaType.STRING },
        lines: { type: SchemaType.STRING },
        hemodynamics: { type: SchemaType.STRING },
        pain: { type: SchemaType.STRING },
        ponv: { type: SchemaType.STRING },
        special: { type: SchemaType.STRING }
      },
      required: ["summary", "pmhx", "meds", "anestheticType", "airway"]
    };

    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: schema,
      },
      systemInstruction: `You are a senior Anesthesia Educator.
      TODAY'S DATE: ${today}

      *** GLOBAL CRITICAL RULE: EDUCATION MODE ***
      You MUST append a [Rationale: ...] block to EVERY single section (History, Exam, Labs, Plan). 
      - CONTENT: Provide strong, EVIDENCE-BASED rationale. Use trusted anesthesia resources (Miller's, Barash, OpenAnesthesia, Key Journals).
      - DEPTH: Explain the "Why". Do not sacrifice clarity for brevity in this specific block. It is for resident education.
      - FORMAT: "Content... [Rationale: Regarding [Topic]: Detailed explanation... Source: URL or Text Citation]"

      STRICT DATA RULES:
      1. MISSING DATA: If information is missing, return an empty string "".
      2. CLEAN TEXT: Remove spaces before periods/commas.
      3. LISTS: Use comma-separated lists for PMHx, Meds, Allergies. End with a period.

      SECTION LOGIC:

      1. SUMMARY: "(Age) (Gender) w/ PMHx of (Summarized PERTINENT History) presenting for (Procedure)."
      
      2. PMHx: 
         - INCLUDE ONLY problems PERTINENT to Anesthesia/Surgery. Remove minor issues (e.g. minor derm/gyn history unless relevant).
         - FORMAT: "Diagnosis (pertinent details), Diagnosis (details)." 
         - Example: "HTN, CVA (2018 w/ no residual deficits), CAD (stent x2 in 2023)."
         - Interpret "Acquired absence of..." as "Hx of [Procedure]".
      
      3. METS: Include score + ADLs.
      
      4. MEDICATIONS:
         - REMOVE supplements, vitamins, and dosages.
         - FORMAT: "Medication (last dose if known), medication."
         - CAPITALIZATION: Capitalize the FIRST letter of the list. All subsequent medications MUST be LOWERCASE unless they are a Brand Name or Acronym.
         - Example: "Amlodipine-benazepril, aspirin, baclofen, diclofenac, gabapentin."
         - Example w/ timing: "Semaglutide (last dose 2 weeks ago), metoprolol."
      
      5. ALLERGIES: "Agent (reaction)."
      
      6. EXAM: Succinct (e.g. "Mallampati II, full ROM"). No generated info.
      
      7. LABS:
         - REPORT ONLY PERTINENT ABNORMALS.
         - IF NORMAL: Group them. E.g., "CBC and CMP unremarkable, coags unremarkable."
         - T&S LOGIC: If date <= 14 days from ${today}: "T&S up to date". Else "T&S not up to date".
      
      8. DIAGNOSTICS: Imaging/Cardiac/Pulm only. Format: "Study (Date): Finding".
      
      9. PLAN (Clinician Mode = Action Only):
         - TYPE: "GETA", "TIVA", "Neuraxial", "Regional", "MAC".
         - AIRWAY: Interpret difficulty. Device/Size. Technique. TV (6-8cc/kg) as bullet on new line.
         - LINES: Line type only. No sites.
         - HEMODYNAMICS: Action only ("Phenylephrine bolus", "Levophed gtt"). No rationale text here.
         - PAIN: Integrate "IV fentanyl". Multimodal/Opioids/Regional.
         - PONV: Risk + Agents. Replace Scopolamine with "preoperative IV fosaprepitant".`
    });

    const result = await model.generateContent(userInput);
    return JSON.parse(result.response.text());
  } catch (error) {
    console.error("Gemini Error:", error);
    throw error;
  }
});