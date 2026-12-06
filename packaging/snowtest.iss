; SnowTest's Windows installer.
;
; Per-user and registry-free on purpose. No administrator prompt, no UAC, and
; nothing written outside the folders the person chooses: CreateUninstallRegKey
; is off, so there is no Add/Remove Programs entry either. Uninstalling means
; running unins000.exe in the install folder, or deleting that folder.
;
; Everything the app needs is already in the folder: packaging/build.sh stages
; release\SnowTest-<version> with the bundled runtime, the compiled server and
; its production dependencies. This script only wraps it, asks three questions
; and writes the answers into SnowTest.conf.
;
; Building by hand means passing the version - the script holds none of its
; own, so there is one number to bump instead of two:
;
;   ISCC.exe /DAppVersion=<version> packaging\snowtest.iss

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

#define AppName "SnowTest"
#define AppPublisher "Srinivas Chaturvedula"
#define ConfName "SnowTest.conf"

[Setup]
AppId={{9F3A5C72-6B14-4E8D-A0C2-5D7B1E9F4A63}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
; Ask where the program goes, every time: a portable app that remembers a
; path from last year is not portable. Per-user, so the answer needs no
; administrator rights.
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
DisableDirPage=no
UsePreviousAppDir=no
UsePreviousGroup=no
UsePreviousTasks=no
PrivilegesRequired=lowest
; No registry at all, and still uninstallable: the uninstaller lives in the
; install folder and is listed on the Start menu.
CreateUninstallRegKey=no
Uninstallable=yes
OutputDir=..\release
OutputBaseFilename=SnowTest-{#AppVersion}-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\icon.ico
UninstallDisplayName={#AppName} {#AppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "startmenu"; Description: "Create a Start menu shortcut"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; The staged folder, whole. Inno does not expand {#Version} inside a #define,
; so the version goes in the path literally here.
Source: "..\release\{#AppName}-{#AppVersion}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\SnowTest.cmd"; IconFilename: "{app}\icon.ico"; Tasks: startmenu
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"; Tasks: startmenu
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\SnowTest.cmd"; IconFilename: "{app}\icon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\SnowTest.cmd"; Description: "Start SnowTest"; Flags: nowait postinstall skipifsilent

[Code]
var
  DataDirPage: TInputDirWizardPage;
  PortPage: TInputQueryWizardPage;
  { What the field held before anyone touched it, so "untouched" is knowable. }
  InitialDataDir: String;

procedure InitializeWizard;
begin
  DataDirPage := CreateInputDirPage(wpSelectDir,
    'Data folder',
    'Where should SnowTest keep its databases?',
    'This follows the program folder unless you choose another one. Point it at a folder that already holds databases to carry on where the last install left off.',
    False, '');
  DataDirPage.Add('Data folder:');
  InitialDataDir := ExpandConstant('{localappdata}\{#AppName}\data');
  DataDirPage.Values[0] := InitialDataDir;

  PortPage := CreateInputQueryPage(DataDirPage.ID,
    'Port',
    'Which port should SnowTest listen on?',
    'The server answers on 127.0.0.1 at this port, and nothing outside this machine can reach it. 3030 is what the container uses, so one set of connection settings works for both.');
  PortPage.Add('Port:', False);
  PortPage.Values[0] := '3030';
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Port: Integer;
begin
  Result := True;
  if CurPageID = DataDirPage.ID then
  begin
    if Trim(DataDirPage.Values[0]) = '' then
    begin
      MsgBox('Choose a folder for the databases.', mbError, MB_OK);
      Result := False;
    end;
  end;
  if CurPageID = PortPage.ID then
  begin
    Port := StrToIntDef(Trim(PortPage.Values[0]), 0);
    if (Port < 1) or (Port > 65535) then
    begin
      MsgBox('The port must be a whole number between 1 and 65535.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;

{ The data folder follows the program folder. Filled in when the page is shown
  rather than when the wizard is built, so it sees the folder just chosen; a
  path typed or browsed is left alone, and going back to pick another program
  folder re-derives it. }
procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID <> DataDirPage.ID then
    Exit;
  if (DataDirPage.Values[0] = '') or (DataDirPage.Values[0] = InitialDataDir) then
    DataDirPage.Values[0] := ExpandConstant('{app}\data');
end;

{ Backslashes are the only character that needs escaping in a Windows path
  inside JSON, and doubling them is all there is to it. }
function JsonPath(Path: String): String;
begin
  Result := Path;
  StringChangeEx(Result, '\', '\\', True);
end;

{ Written out line by line rather than edited in place: the file that ships is
  valid JSON on its own, and this replaces it with the answers from the wizard.
  UTF-8 without a BOM, because a BOM is not JSON and the app reads the file
  through JSON.parse. }
procedure CurStepChanged(CurStep: TSetupStep);
var
  Conf, DataDir: String;
  Lines: TArrayOfString;
begin
  if CurStep <> ssPostInstall then
    Exit;

  Conf := ExpandConstant('{app}\{#ConfName}');
  DataDir := Trim(DataDirPage.Values[0]);
  { A silent install never shows the page, so the untouched default arrives here. }
  if (DataDir = '') or (DataDir = InitialDataDir) then
    DataDir := ExpandConstant('{app}\data');

  SetArrayLength(Lines, 6);
  Lines[0] := '{';
  Lines[1] := '  "port": ' + Trim(PortPage.Values[0]) + ',';
  Lines[2] := '  "host": "127.0.0.1",';
  Lines[3] := '  "dataDir": "' + JsonPath(DataDir) + '",';
  Lines[4] := '  "stageRoot": "' + JsonPath(AddBackslash(DataDir) + 'stages') + '"';
  Lines[5] := '}';

  if not SaveStringsToUTF8FileWithoutBOM(Conf, Lines, False) then
    MsgBox('SnowTest could not write ' + Conf + '. Set port, dataDir and stageRoot in that file by hand before starting it.', mbError, MB_OK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep <> usUninstall then
    Exit;
  if UninstallSilent then
    Exit;
  { The data folder is never removed: this uninstaller only takes away what it
    installed, and the databases were not part of that. }
  MsgBox('Uninstalling removes the program and leaves your databases where they are.'
    + #13#10#13#10
    + 'They live in the data folder you chose during the install. Delete that folder by hand if you want them gone.',
    mbInformation, MB_OK);
end;
