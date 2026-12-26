on run
  set projectRoot to (system attribute "MICROFORGE_PROJECT_ROOT")
  if projectRoot is "" then set projectRoot to (POSIX path of (path to home folder)) & "Library/Application Support/MicroForge/project"
  set appExecutable to projectRoot & "/launcher/microforge-launch.sh"
  set logFile to projectRoot & "/runtime/microforge-launcher.log"
  try
    do shell script "/bin/mkdir -p " & quoted form of (projectRoot & "/runtime") & " ; cd " & quoted form of projectRoot & " ; " & quoted form of appExecutable & " >> " & quoted form of logFile & " 2>&1"
  on error errMsg number errNum
    display dialog "MicroForge Launcher could not start the local operator console." & return & return & errMsg buttons {"OK"} default button "OK" with icon stop
  end try
end run
