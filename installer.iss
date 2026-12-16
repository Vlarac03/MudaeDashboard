#ifndef MyAppVersion
  #define MyAppVersion "2.0.10"
#endif

[Setup]
AppId={{7B6F5C4E-8E9F-4C2B-9B7A-3C4A2D1E5F60}
AppName=MudaeDashboard
AppVersion={#MyAppVersion}
AppPublisher=Vlarac
AppPublisherURL=https://github.com/Vlarac03/MudaeDashboard
DefaultDirName={localappdata}\Programs\MudaeDashboard
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=MudaeDashboard-Setup
SetupIconFile=icones\tauler.ico
UninstallDisplayIcon={app}\MudaeDashboard.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=force
RestartApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "dist\MudaeDashboard\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\MudaeDashboard"; Filename: "{app}\MudaeDashboard.exe"
Name: "{autodesktop}\MudaeDashboard"; Filename: "{app}\MudaeDashboard.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\MudaeDashboard.exe"; Description: "{cm:LaunchProgram,MudaeDashboard}"; Flags: nowait postinstall skipifsilent
