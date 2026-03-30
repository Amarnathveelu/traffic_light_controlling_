---
description: How to setup and run the Smart Traffic System (Webcam & Analytics)
---

# 🚦 Smart Traffic System Workflow

Follow these steps to get the system running with webcam input and real-time dashboard updates.

### 1. Start the Backend
Navigate to the `backend` folder and start the server.
```powershell
cd backend
npm install
npm start
```
> [!NOTE]
> The backend runs on `http://localhost:5000`.

### 2. Start the Frontend
Navigate to the `frontend` folder and start the dev server.
```powershell
cd frontend
npm install
npm run dev
```
> [!NOTE]
> Open `http://localhost:5173` in your browser to see the dashboard.

### 3. Setup the AI Pipeline
Navigate to the `ai` folder and install Python dependencies.
```powershell
cd ai
pip install -r requirements.txt
```

### 4. Provide Webcam Input
Navigate to the `ai` folder and run the script directly:
```powershell
cd ai
python main.py --source 0 --preview
```
- `--source 0`: Uses the default webcam.
- `--preview`: Shows a window with detection boxes.

### 5. Verify Real-time Data
- Once the AI script starts, you will see an "Alert" in the console confirming the webcam is ON.
- Open the dashboard (port 5173) to see the vehicle counts and traffic density updating live.
