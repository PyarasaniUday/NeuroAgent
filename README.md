# 🧠 NeuroAgent – AI-Powered EEG Signal Analysis and Artifact Removal System

![Python](https://img.shields.io/badge/Python-3.x-blue)
![MNE](https://img.shields.io/badge/MNE--Python-EEG-green)
![TensorFlow](https://img.shields.io/badge/CNN-Artifact%20Classifier-orange)
![React](https://img.shields.io/badge/React-Vite-61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-Backend-339933)
![n8n](https://img.shields.io/badge/n8n-Workflow%20Automation-EA4B71)
![Supabase](https://img.shields.io/badge/Supabase-Database-3ECF8E)

---

## 📖 Project Overview

**NeuroAgent** is an AI-powered system that automatically detects and removes artifacts from EEG (Electroencephalography) recordings and reconstructs a clean signal.

EEG signals are often corrupted by artifacts such as eye blinks, muscle movements, channel noise and environmental interference. Removing them manually is time-consuming and inconsistent. NeuroAgent automates the complete process using signal processing, Independent Component Analysis (ICA), multi-source evidence fusion, a CNN artifact classifier, an AI/LLM agent and n8n workflow automation, all accessible through a web dashboard.

The project implements a complete end-to-end pipeline including:

- EEG File Upload (EDF format)
- Preprocessing and Filtering
- ICA Decomposition
- Component Analysis using ICLabel, ALICE and PSD
- CNN-based Artifact Classification
- Evidence Fusion and AI-Assisted Keep / Remove / Review Decisions
- Artifact Removal and EEG Reconstruction
- Quality Assessment and Clinical Summary Report
- Dashboard with Sign Up, Login (OTP verification) and Analysis History

---

## ✨ Features

✅ Automated EEG Processing Workflow  
✅ EDF File Upload and Batch Processing  
✅ Preprocessing and Filtering using MNE-Python  
✅ Independent Component Analysis (ICA)  
✅ Component Analysis using ICLabel, ALICE and PSD  
✅ CNN Artifact Classifier  
✅ Evidence Fusion across multiple analysis methods  
✅ AI/LLM-Assisted Artifact Decisions (Keep / Remove / Review)  
✅ Workflow Automation using n8n  
✅ Sign Up, Login and OTP Verification  
✅ Before / After Signal Comparison Charts  
✅ Quality Assessment of Reconstructed EEG  
✅ Clinical Summary Report Generation  
✅ Analysis Status and History  
✅ Human Review for Uncertain Components  

---

## 🏗️ System Architecture

![Architecture](docs/architecture.png)
<!-- Add your final architecture image at docs/architecture.png -->

**Flow:**

```
User → Frontend → Backend → n8n → Python EEG Processing → AI Agent → Results
```

Supabase supports data storage and analysis history.

### 🖥️ Frontend – React + Vite + Tailwind CSS
- Sign up, login and OTP verification
- Upload EEG recordings
- Start analysis and track status
- ICA, reconstruction and workflow views
- Before / After charts
- Analysis history and reports

### ⚙️ Backend – Node.js (`server.js`)
- Handles API requests
- Authentication and sessions
- Communication between the frontend and the processing components

### 🔁 Workflow Automation – n8n
- Triggered through a webhook when analysis starts
- Connects and runs the stages of the EEG pipeline in sequence
- Branches the flow based on the result
- Logs the status and duration of every execution

### 🧪 EEG Processing – Python + MNE-Python
- Preprocessing and filtering
- ICA decomposition
- Feature extraction
- ICLabel, ALICE and PSD analysis
- CNN artifact classification
- Evidence fusion
- Signal reconstruction and quality check

### 🤖 AI / LLM Agent
- Evaluates each independent component using the fused evidence
- Recommends keep, remove or review, with a rationale

### 💾 Database – Supabase
- Stores user data and analysis history

---

## 🎯 Objectives

- Automate EEG signal preprocessing.
- Identify artifacts using signal-processing techniques.
- Use AI-assisted classification for artifact identification.
- Reconstruct cleaner EEG signals.
- Provide an easy-to-use dashboard for monitoring analysis results.

---

## 🔄 EEG Processing Workflow

```
EEG Upload (EDF)
        │
        ▼
Preprocessing & Filtering
        │
        ▼
ICA Decomposition
        │
        ▼
Multi-Modal Component Analysis (ICLabel, ALICE, PSD, Features)
        │
        ▼
CNN Artifact Classifier
        │
        ▼
Evidence Fusion
        │
        ▼
AI-Assisted Decision (Keep / Remove / Review)
        │
        ▼
Artifact Removal & EEG Reconstruction
        │
        ▼
Quality Check & Report
        │
        ▼
Clean EEG ✅
```

> Human review can be included when the system needs confirmation before accepting the result.

---

## 🚀 Novelties over the Base Paper

- **n8n orchestration layer** for automated, traceable workflow execution
- **CNN artifact classifier** added to the analysis tools
- **Evidence fusion** of ICLabel, ALICE, PSD, engineered features and CNN predictions
- **Complete web application** with authentication, dashboard, charts and analysis history
- **Keep / Remove / Review decisions**, so low-confidence components go to a human instead of being guessed
- **Automatic clinical summary report** for each recording

---

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| React + Vite + Tailwind CSS | Frontend development |
| TypeScript | Frontend code |
| Node.js | Backend development |
| Python | EEG processing |
| MNE-Python | EEG signal analysis |
| ICA, ICLabel, ALICE, PSD | Component separation and analysis |
| CNN | Artifact classification |
| n8n | Workflow automation |
| AI / LLM | Component decision assistance |
| Supabase | Database and storage integration |
| Git & GitHub | Version control |

---

## 📁 Project Structure

<!-- Based on your VS Code folder. Adjust if you reorganise. -->
```
NeuroAgent/
│
├── backend/
│   ├── data/
│   ├── models/               # trained model files
│   ├── src/
│   └── requirements.txt
│
├── n8n/                      # exported n8n workflow (JSON)
│
├── src/
│   ├── api/                  # analysis, eeg, history, reconstruction, report APIs
│   ├── components/           # charts, eeg, history, ica, layout, reconstruction, workflow
│   ├── context/
│   ├── pages/                # SignIn, SignUp, OTP verification, dashboard
│   ├── types/
│   ├── App.tsx
│   ├── main.tsx
│   │
│   ├── load_data.py          # EDF loading
│   ├── preprocess.py         # preprocessing and filtering
│   ├── ica.py                # ICA decomposition
│   ├── iclabel.py            # ICLabel analysis
│   ├── alice.py              # ALICE analysis
│   ├── psd.py                # power spectral density
│   ├── features.py           # engineered IC features
│   ├── cnn_model.py          # CNN architecture
│   ├── cnn_inference.py      # CNN prediction
│   ├── evidence_fusion.py    # combines all evidence
│   ├── llm_neuroagent.py     # AI/LLM agent decisions
│   ├── neuroagent.py         # main agent
│   ├── reconstruction.py     # artifact removal and clean EEG
│   ├── quality_check.py      # quality assessment
│   ├── generate_report.py    # clinical summary report
│   ├── pipeline_runner.py    # runs the full pipeline
│   ├── batch_process.py      # batch processing
│   ├── build_training_data.py / train_model.py / evaluate_model.py
│   └── dataset_inventory.py
│
├── server.js                 # Node.js backend
├── api_helper.py
├── index.html
├── package.json
├── tailwind.config.js
├── vite.config.mts
└── README.md
```

---

## ⚙️ Installation

**1. Clone the repository**

```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
cd YOUR_REPOSITORY
```

**2. Install frontend and backend dependencies**

```bash
npm install
```

**3. Create the Python environment and install dependencies**

```bash
python -m venv venv
venv\Scripts\activate
pip install -r backend/requirements.txt
```

(On Linux/macOS use `source venv/bin/activate`.)

**4. Install and start n8n**

```bash
npx n8n
```

Open `http://localhost:5678`, import the workflow from the `n8n/` folder and publish it.

**5. Environment variables**

Create a `.env` file in the project root with your Supabase, email/OTP and AI/LLM credentials.  
Never commit this file.

---

## ▶️ Run the Project

1. Start n8n (`http://localhost:5678`)
2. Start the backend
   ```bash
   node server.js
   ```
3. Start the frontend
   ```bash
   npm run dev
   ```
4. Open the dashboard, sign up or log in, upload an EEG file in EDF format and click **Start Analysis**.

---

## 📊 Future Improvements

- Improve artifact classification accuracy
- Test with larger EEG datasets
- Improve real-time EEG processing
- Enhance AI-based component classification
- Improve visualization of EEG signals and quality metrics

---

## 👨‍💻 Contributors

**Project ID:** G1498 | **Department:** CSE (AI & ML) | **College:** Keshav Memorial College of Engineering (KMCE)  
**Mentor:** Dr. Shilpa Mam

| Name | GitHub |
|---|---|
| Pyarasani Uday Kumar | https://github.com/PyarasaniUday |
| Ekshitha | https://github.com/ekshitha86 |
| Karthikeshwar Ananthapur | https://github.com/KarthikeshwarAnanthapur |
| Harika | https://github.com/harika880 |
| Uday Kiran | https://github.com/UdayKiranNarsetty |

---

## 📜 License

This project is developed for academic, educational and research purposes.

---

## ⭐ Support

If you found this project useful:

⭐ Star this repository  
🍴 Fork this repository  
🤝 Contribute to improve NeuroAgent

---

## 📧 Contact

For suggestions, collaborations or improvements, feel free to connect with any of the project contributors through their GitHub profiles.
