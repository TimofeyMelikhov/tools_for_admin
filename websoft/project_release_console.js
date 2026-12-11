<%
var CONFIG = {
  TARGET_PATH: '/_wt/adminTool/systemManagement/releases'
};

Request.AddRespHeader('Cache-Control', 'no-store');
Request.Redirect(CONFIG.TARGET_PATH);
%>
