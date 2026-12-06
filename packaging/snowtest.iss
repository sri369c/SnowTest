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
  { The uninstaller reads the data folder out of the conf before the files go,
    because the conf is one of the files that goes. }
  DataDirAtUninstall: String;
  DeleteData: Boolean;
  DataDirLooksOurs: Boolean;

{ True when the folder exists and holds nothing. }
function IsEmptyFolder(const Path: String): Boolean;
var
  Found: TFindRec;
begin
  Result := True;
  if not DirExists(Path) then
    Exit;
  if FindFirst(AddBackslash(Path) + '*', Found) then
  begin
    try
      repeat
        if (Found.Name <> '.') and (Found.Name <> '..') then
        begin
          Result := False;
          Exit;
        end;
      until not FindNext(Found);
    finally
      FindClose(Found);
    end;
  end;
end;

{ A folder is SnowTest's own only when it holds a file nothing else creates: the
  query history every start writes, or the default database. The name matters
  here, not the extension: someone else's .duckdb files are not ours to touch. }
function LooksLikeSnowTestData(const Path: String): Boolean;
begin
  Result := DirExists(Path) and
    (FileExists(AddBackslash(Path) + 'query_history.db') or
     FileExists(AddBackslash(Path) + 'SNOWTEST.duckdb'));
end;

{ A folder that already holds someone else's files is never used as the data
  folder. Pointing SnowTest at Documents must not scatter databases through it,
  and must not leave an uninstall looking at a folder it could delete. The
  databases go into a snowtest_data folder inside whatever was chosen. }
function ResolveDataDir(const Chosen: String): String;
var
  Path: String;
begin
  Path := Chosen;
  if (Path <> '') and (Copy(Path, Length(Path), 1) = '\') then
    Path := Copy(Path, 1, Length(Path) - 1);
  Result := Path;
  if not DirExists(Path) then
    Exit;
  if LooksLikeSnowTestData(Path) or IsEmptyFolder(Path) then
    Exit;
  { Anything else gets a folder of ours inside it, even one already called
    snowtest_data: a folder with other people's files in it is not ours to use. }
  Result := AddBackslash(Path) + 'snowtest_data';
end;

procedure InitializeWizard;
begin
  DataDirPage := CreateInputDirPage(wpSelectDir,
    'Data folder',
    'Where should SnowTest keep its databases?',
    'This follows the program folder unless you choose another one. Point it at an existing SnowTest data folder to carry on where the last install left off. A folder that already holds other files is never used as it is: the databases go into a snowtest_data folder inside it.',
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
  Resolved: String;
begin
  Result := True;
  if CurPageID = DataDirPage.ID then
  begin
    if Trim(DataDirPage.Values[0]) = '' then
    begin
      MsgBox('Choose a folder for the databases.', mbError, MB_OK);
      Result := False;
    end
    else
    begin
      Resolved := ResolveDataDir(Trim(DataDirPage.Values[0]));
      if CompareText(Resolved, Trim(DataDirPage.Values[0])) <> 0 then
      begin
        DataDirPage.Values[0] := Resolved;
        MsgBox('That folder already holds other files, so it is not used as it is.'
          + #13#10#13#10 + 'SnowTest will keep its databases in:' + #13#10 + Resolved,
          mbInformation, MB_OK);
      end;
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
    DataDirPage.Values[0] := ExpandConstant('{app}\snowtest_data');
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
    DataDir := ExpandConstant('{app}\snowtest_data');
  { The same rule the page applies, in case this ran without the page. }
  DataDir := ResolveDataDir(DataDir);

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

{ The data folder, read back out of the conf this installer wrote. Parsed by hand
  rather than with a JSON library: the file shape is ours, one key per line, and
  the only escaping in it is a doubled backslash. }
function ReadConfValue(const Key: String): String;
var
  Lines: TArrayOfString;
  Index, Colon: Integer;
  Line: String;
begin
  Result := '';
  if not LoadStringsFromFile(ExpandConstant('{app}\{#ConfName}'), Lines) then
    Exit;
  for Index := 0 to GetArrayLength(Lines) - 1 do
  begin
    Line := Trim(Lines[Index]);
    if Pos('"' + Key + '"', Line) = 0 then
      Continue;
    Colon := Pos(':', Line);
    if Colon = 0 then
      Exit;
    Line := Trim(Copy(Line, Colon + 1, Length(Line)));
    { Strings are quoted; the port is a bare number. }
    if Copy(Line, 1, 1) = '"' then
    begin
      Line := Copy(Line, 2, Length(Line));
      Result := Copy(Line, 1, Pos('"', Line) - 1);
      StringChangeEx(Result, '\\', '\', True);
    end
    else
    begin
      if Pos(',', Line) > 0 then
        Line := Copy(Line, 1, Pos(',', Line) - 1);
      Result := Trim(Line);
    end;
    Exit;
  end;
end;

{ Never hand DelTree a root or a fragment: four characters is the shortest real
  folder this can name (C:\x), and anything shorter is a mistake worth refusing. }
function SafeToDelete(const Path: String): Boolean;
begin
  Result := Length(Path) >= 4;
end;

{ Is the program holding this port SnowTest itself? A listening socket is not
  enough: any other app can own that port, and refusing to uninstall because of
  one would be wrong. The bundled runtime ships as snowtest.exe, a name nothing
  else on the machine uses, so the owner of the port can be named rather than
  guessed. netstat and tasklist are part of Windows; no WMI, which some machines
  turn off. }
function PortOwnerIsSnowTest(const Port: String): Boolean;
var
  Probe: String;
  Code: Integer;
  Lines: TArrayOfString;
  Index, Tail: Integer;
  Line, Owner: String;
begin
  Result := False;
  if Port = '' then
    Exit;

  Probe := ExpandConstant('{tmp}\snowtest-port.txt');
  if not Exec(ExpandConstant('{cmd}'), '/c netstat -ano -p tcp > "' + Probe + '"', '',
    SW_HIDE, ewWaitUntilTerminated, Code) then
    Exit;
  if not LoadStringsFromFile(Probe, Lines) then
  begin
    DeleteFile(Probe);
    Exit;
  end;

  { The PID is the last column of a LISTENING line. }
  Owner := '';
  for Index := 0 to GetArrayLength(Lines) - 1 do
  begin
    Line := Lines[Index];
    if (Pos(':' + Port, Line) = 0) or (Pos('LISTENING', Line) = 0) then
      Continue;
    Tail := Length(Line);
    while (Tail >= 1) and ((Line[Tail] < '0') or (Line[Tail] > '9')) do
      Tail := Tail - 1;
    while (Tail >= 1) and (Line[Tail] >= '0') and (Line[Tail] <= '9') do
    begin
      Owner := Line[Tail] + Owner;
      Tail := Tail - 1;
    end;
    Break;
  end;

  if Owner <> '' then
  begin
    if Exec(ExpandConstant('{cmd}'),
      '/c tasklist /FI "PID eq ' + Owner + '" /FO CSV /NH > "' + Probe + '"', '',
      SW_HIDE, ewWaitUntilTerminated, Code) and LoadStringsFromFile(Probe, Lines) then
    begin
      for Index := 0 to GetArrayLength(Lines) - 1 do
        if Pos('snowtest.exe', Lowercase(Lines[Index])) > 0 then
          Result := True;
    end;
  end;

  DeleteFile(Probe);
end;

{ Asked before anything is removed, so the answer can still change the outcome. A
  custom form rather than a wizard page: Inno's uninstaller has no pages, and a
  message box has no place for a check box. }
function InitializeUninstall: Boolean;
var
  Form: TSetupForm;
  Text, Note: TNewStaticText;
  Check: TNewCheckBox;
  Accept, Reject: TNewButton;
begin
  Result := True;
  DataDirAtUninstall := ReadConfValue('dataDir');
  DataDirLooksOurs := LooksLikeSnowTestData(DataDirAtUninstall) or IsEmptyFolder(DataDirAtUninstall);

  { A running server holds its database files open, so removing the program under
    it fails halfway. Only our own process counts, not whatever else may be using
    the port. }
  if PortOwnerIsSnowTest(ReadConfValue('port')) then
  begin
    if not UninstallSilent then
      MsgBox('SnowTest is still running on port ' + ReadConfValue('port') + '.' + #13#10#13#10
        + 'Close the SnowTest window in the taskbar (or press Ctrl+C in it), then run the uninstaller again.',
        mbError, MB_OK);
    Result := False;
    Exit;
  end;

  { Silent uninstalls answer on the command line: unins000.exe /VERYSILENT /DELETE_DATA=1 }
  DeleteData := ExpandConstant('{param:DELETE_DATA|}') <> '';
  if UninstallSilent then
    Exit;

  { Width and height are given in pixels and scaled by Inno itself (6.6+). }
  Form := CreateCustomForm(470, 210, False, False);
  try
    Form.Caption := 'Uninstall SnowTest';
    Form.Position := poScreenCenter;

    Text := TNewStaticText.Create(Form);
    Text.Parent := Form;
    Text.Left := ScaleX(16);
    Text.Top := ScaleY(16);
    Text.Width := ScaleX(438);
    Text.AutoSize := False;
    Text.WordWrap := True;
    Text.Caption := 'Remove SnowTest from this computer? The server, its shortcuts and the uninstaller go.';

    { The box is only offered when the folder can be identified as ours. Pointed
      somewhere else by a hand-edited conf, the folder is named but not offered. }
    Check := nil;
    if (DataDirAtUninstall <> '') and DataDirLooksOurs then
    begin
      Check := TNewCheckBox.Create(Form);
      Check.Parent := Form;
      Check.Left := ScaleX(16);
      Check.Top := ScaleY(76);
      Check.Width := ScaleX(438);
      Check.Caption := 'Also delete my databases, in ' + DataDirAtUninstall;
      { Unticked: uninstalling a program is not a request to lose the data. }
      Check.Checked := False;
    end
    else if DataDirAtUninstall <> '' then
    begin
      Note := TNewStaticText.Create(Form);
      Note.Parent := Form;
      Note.Left := ScaleX(16);
      Note.Top := ScaleY(72);
      Note.Width := ScaleX(438);
      Note.AutoSize := False;
      Note.WordWrap := True;
      Note.Caption := 'The folder named in SnowTest.conf (' + DataDirAtUninstall
        + ') does not look like SnowTest''s data, so it will be left alone.';
    end;

    Accept := TNewButton.Create(Form);
    Accept.Parent := Form;
    Accept.Caption := 'Uninstall';
    Accept.ModalResult := mrOk;
    Accept.Width := ScaleX(96);
    Accept.Left := Form.ClientWidth - ScaleX(214);
    Accept.Top := Form.ClientHeight - ScaleY(42);

    Reject := TNewButton.Create(Form);
    Reject.Parent := Form;
    Reject.Caption := 'Cancel';
    Reject.ModalResult := mrCancel;
    Reject.Width := ScaleX(96);
    Reject.Left := Form.ClientWidth - ScaleX(110);
    Reject.Top := Form.ClientHeight - ScaleY(42);

    if Form.ShowModal <> mrOk then
    begin
      Result := False;
      Exit;
    end;
    DeleteData := Assigned(Check) and Check.Checked;
  finally
    Form.Free;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep <> usPostUninstall then
    Exit;

  { Checked again here, not just in the form: a silent uninstall never sees the
    form, and a folder can change between the two. }
  if DeleteData and SafeToDelete(DataDirAtUninstall) then
  begin
    if not (LooksLikeSnowTestData(DataDirAtUninstall) or IsEmptyFolder(DataDirAtUninstall)) then
    begin
      MsgBox('SnowTest did not delete ' + DataDirAtUninstall + ' because it does not look like a SnowTest data folder.'
        + #13#10#13#10
        + 'Nothing in it was touched. SnowTest only removes a folder holding its own files; delete this one by hand if you are sure it is safe.',
        mbError, MB_OK);
      Exit;
    end;
    if DelTree(DataDirAtUninstall, True, True, True) then
      Exit;
    MsgBox('SnowTest could not remove ' + DataDirAtUninstall + '.' + #13#10#13#10
      + 'Delete that folder by hand if you want it gone.', mbError, MB_OK);
    Exit;
  end;

  if UninstallSilent then
    Exit;
  if DataDirAtUninstall = '' then
  begin
    MsgBox('The program and its shortcuts are gone. The folder holding its databases was left alone.', mbInformation, MB_OK);
    Exit;
  end;
  MsgBox('The program and its shortcuts are gone. Your databases are still in:'
    + #13#10#13#10 + DataDirAtUninstall + #13#10#13#10
    + 'Delete that folder by hand if you want them gone.',
    mbInformation, MB_OK);
end;
