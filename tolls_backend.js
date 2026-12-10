<%
Request.RespContentType = "application/json";
Request.AddRespHeader("Content-Security-Policy", "frame-ancestors 'self'");
Request.AddRespHeader("X-XSS-Protection", "1");
Request.AddRespHeader("X-Frame-Options", "SAMEORIGIN");

var CONFIG = {
  ASSESSMENT_CATEGORY_ID: '7196223977071540682',
  MAX_SCORE_CUSTOM_FIELD_CODE: 'max_score',
  LOG_NAME: 'tools_log',
  PERSON_LOOKUP_BATCH_SIZE: 500,
  QUESTION_HISTORY_DAYS: 5,
  MENU: [
    {
      id: 1,
      title: 'Управление обучением',
      route: '/TrainingManagement',
      image: '/download_file.html?file_id=7211847675551799640',
      accessParam: 'accessTrainingManagementId'
    },
    {
      id: 2,
      title: 'Управление группами',
      route: '/groupManagement',
      image: '/download_file.html?file_id=7211847730371951683',
      accessParam: 'groupManagement'
    },
    {
      id: 3,
      title: 'Назначение адаптации',
      route: '/AssignAdapt',
      image: '/download_file.html?file_id=7211847826781758933',
      accessParam: 'adaptationGroup'
    },
    {
      id: 4,
      title: 'Управление наставниками',
      route: '/mentorManagement',
      image: '/download_file.html?file_id=7211847794811690062',
      accessParam: 'mentorManagementGroup'
    }
  ],
  METHOD_SECTIONS: {
    getCourses: 1,
    getAssessments: 1,
    uploadingQuestions: 1,
    getRecentQuestions: 1,
    createAssessment: 1,
    getGroups: 2,
    getCollaborators: 2,
    addToGroup: 2,
    deletePersonFromGroup: 2,
    moveToGroup: 2,
    installLeader: 2,
    getPersonsGroup: 2,
    assignAdaptation: 3,
    rewardsUpdate: 4,
    mentorsProfileUpdate: 4,
    checkMentorsData: 4
  }
};

var responseError;

function getParam(name) {
  return tools_web.get_web_param(curParams, name, undefined, 0);
}

function selectAll(query) {
  return ArraySelectAll(tools.xquery('sql: ' + query));
}

function sqlText(value) {
  if (value === null || value === undefined) {
    return 'CAST(NULL AS nvarchar(4000))';
  }

  return 'N' + SqlLiteral('' + value);
}

function HttpError(errorObject) {
  responseError = errorObject;
  throw new Error(errorObject.message);
}

function log(message, type) {
  type = IsEmptyValue(type) ? 'INFO' : StrUpperCase(type);
  if (ObjectType(message) === 'JsObject' || ObjectType(message) === 'JsArray') {
    message = tools.object_to_text(message, 'json');
  }
  EnableLog(CONFIG.LOG_NAME, true);
  LogEvent(CONFIG.LOG_NAME, '[' + type + '][tools][' + customWebTemplate.id + ']: ' + message);
  EnableLog(CONFIG.LOG_NAME, false);
}

function checkUserRole(userId) {
  var groupIds = [];
  var menuItems = [];
  var groupId;
  var menuItem;

  for (menuItem in CONFIG.MENU) {
    groupIds.push(OptInt(getParam(menuItem.accessParam), 0));
  }

  var configuredIds = ArraySelectDistinct(ArraySelect(groupIds, 'This != 0'), 'This');
  if (ArrayCount(configuredIds) === 0) {
    return menuItems;
  }

  var memberships = ArraySelectAll(tools.xquery(
    "for $g in group_collaborators
     where $g/collaborator_id = " + userId + "
       and MatchSome($g/group_id, (" + ArrayMerge(configuredIds, 'This', ',') + "))
     return $g/Fields('group_id')"
  ));

  for (var index = 0; index < CONFIG.MENU.length; index++) {
    groupId = groupIds[index];
    if (groupId !== 0 && ArrayOptFindByKey(memberships, groupId, 'group_id') != undefined) {
      menuItem = CONFIG.MENU[index];
      menuItems.push({
        id: menuItem.id,
        title: menuItem.title,
        route: menuItem.route,
        image: menuItem.image
      });
    }
  }

  return menuItems;
}

function requireSectionAccess(userId, sectionId) {
  if (ArrayOptFindByKey(checkUserRole(userId), sectionId, 'id') == undefined) {
    throw HttpError({ code: 403, message: 'У вас нет доступа к этому разделу.' });
  }
}

function getExcelRows(body) {
  var rows = body.GetOptProperty('excelObj', []);
  if (ObjectType(rows) !== 'JsArray') {
    throw HttpError({ code: 400, message: 'Передайте данные в виде списка строк.' });
  }
  return rows;
}

// Сравнение кириллицы и пробелов остаётся на стороне БД.
function findRightPersons(rows, result, adaptMode) {
  var persons = [];
  var candidatesByRow = [];
  var fields = 'c.id, c.fullname, c.position_name, c.position_parent_name';
  var batchEnd;
  var values;
  var row;
  var candidates;
  var candidate;
  var matches;
  var rowIndex;

  if (adaptMode) {
    fields += ', c.position_id, c.position_parent_id';
  }

  for (var batchStart = 0; batchStart < rows.length; batchStart += CONFIG.PERSON_LOOKUP_BATCH_SIZE) {
    batchEnd = batchStart + CONFIG.PERSON_LOOKUP_BATCH_SIZE;
    values = [];
    for (rowIndex = batchStart; rowIndex < batchEnd && rowIndex < rows.length; rowIndex++) {
      row = rows[rowIndex];
      if (ObjectType(row) !== 'JsObject') {
        throw HttpError({ code: 400, message: 'Некорректные данные сотрудника. Строка ' + (rowIndex + 1) + '.' });
      }
      values.push('(' + rowIndex + ', ' + sqlText(row.GetOptProperty('fullname', null)) + ', '
        + sqlText(row.GetOptProperty('position_name', null)) + ', '
        + sqlText(row.GetOptProperty('position_parent_name', null)) + ')');
      candidatesByRow.push([]);
    }

    candidates = selectAll("
      SELECT input.row_index, " + fields + "
      FROM (VALUES " + values.join(',') + ") AS input(row_index, fullname, position_name, position_parent_name)
      INNER JOIN collaborators c
        ON c.fullname = input.fullname
       AND (input.position_name IS NULL OR c.position_name = input.position_name)
       AND (input.position_parent_name IS NULL OR c.position_parent_name = input.position_parent_name)
      WHERE c.is_dismiss = 0
         OR (c.is_dismiss = 1 AND c.dismiss_date >= DATEADD(month, -3, CAST(GETDATE() AS date)))
    ");

    for (candidate in candidates) {
      rowIndex = OptInt(candidate.row_index);
      candidatesByRow[rowIndex].push(candidate);
    }
  }

  for (rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    matches = candidatesByRow[rowIndex];
    if (matches.length === 0) {
      result.notFoundPersons.push(rows[rowIndex]);
      persons.push(null);
    } else if (matches.length > 1) {
      for (candidate in matches) {
        result.dublicatePersons.push({
          id: '' + candidate.id,
          fullname: RValue(candidate.fullname),
          position_name: RValue(candidate.position_name),
          position_parent_name: RValue(candidate.position_parent_name)
        });
      }
      persons.push(null);
    } else {
      persons.push(matches[0]);
    }
  }

  return persons;
}

function getCourses() {
  var categoryCourseId = getParam("categoryCourseId")
  return selectAll("SELECT c.id, c.name, c.code, c.modification_date FROM courses c CROSS APPLY c.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryCourseId));
}
function getAssessments() {
  var categoryAssessmentsId = getParam("categoryAssessmentsId")
  return selectAll("SELECT id, code, title AS name, modification_date FROM assessments a CROSS APPLY a.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryAssessmentsId));
}
function getGroups() {
  var categoryGroupId = getParam("categoryGroupId")
  return selectAll("SELECT g.id, g.code, g.name, g.modification_date FROM groups g CROSS APPLY g.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryGroupId));
}
function getCollaborators(body) {
  var search = body.GetOptProperty('search', '');
  return selectAll("
    SELECT c.id, c.fullname, c.position_name, c.position_parent_name
    FROM collaborators c
    WHERE c.is_dismiss = 0 AND c.fullname LIKE " + sqlText('%' + search + '%')
  );
}

function getPersonsGroup(body) {
  var groupId = OptInt(body.GetOptProperty('id'), 0);
  if (!groupId) {
    throw HttpError({ code: 400, message: 'Выберите группу.' });
  }

  return selectAll("\
    SELECT\
      c.id,\
      c.fullname,\
      c.position_name,\
      c.position_parent_name\
    FROM\
      group_collaborators gc\
    LEFT JOIN\
      collaborators c\
    ON\
      c.id = gc.collaborator_id\
    WHERE\
      gc.group_id = '" + groupId + "'\
    ")
}

function assignTraining(body, isTest) {
  var selected = body.GetOptProperty('currentObj');
  var objectId = ObjectType(selected) === 'JsObject' ? OptInt(selected.GetOptProperty('id'), 0) : 0;
  var excelData = getExcelRows(body);
  var time = body.GetOptProperty('time', '');
  var testDoc;
  var rightPerson;
  var activation;
  var assignmentId;
  var result = {
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: [],
    prevAssign: [],
    failedPersons: []
  };

  if (!objectId) {
    throw HttpError({ code: 400, message: isTest ? 'Выберите тест.' : 'Выберите курс.' });
  }
  if (excelData.length === 0) {
    throw HttpError({ code: 400, message: 'Добавьте строки с сотрудниками.' });
  }
  if (!time) {
    time = 30;
  }

  var persons = findRightPersons(excelData, result, false);
  for (var index = 0; index < persons.length; index++) {
    rightPerson = persons[index];
    if (rightPerson === null) {
      continue;
    }

    try {
      if (isTest) {
        if (testDoc == undefined) {
          testDoc = tools.open_doc(objectId);
        }
        activation = tools.activate_test_to_person(OptInt(rightPerson.id), objectId, null, null, testDoc.TopElem, null, time);
      } else {
        activation = tools.activate_course_to_person(OptInt(rightPerson.id), objectId, null, null, null, time);
      }
    } catch (error) {
      log('Назначение обучения ' + objectId + ', сотрудник ' + rightPerson.id + ': ' + error, 'ERROR');
      throw HttpError({
        code: 500,
        message: 'Не удалось назначить обучение для строки ' + (index + 1)
          + '. Назначено до остановки: ' + result.counterPersons + ' из ' + excelData.length + '.'
      });
    }

    assignmentId = OptInt(activation);
    if (activation === null || activation === undefined || assignmentId === 0) {
      result.failedPersons.push(excelData[index]);
    } else if (assignmentId != undefined) {
      result.prevAssign.push(excelData[index]);
    } else {
      result.counterPersons++;
    }
  }

  return result;
}

function saveAnswerImagesByPosition(answerList) {
  var savedImages = [];
  var answer;
  var savedImage;

  for (answer in answerList) {
    savedImage = null;
    if (answer.image.data.HasValue) {
      savedImage = {
        name: answer.image.name,
        data: answer.image.data,
        location: answer.image.location
      };
    }
    savedImages.push(savedImage);
  }

  return savedImages;
}

function isInputQuestionType(questionType) {
  return questionType == 'gap_fill' || questionType == 'numerical_fill_in_blank';
}

function getQuestionAnswerOptions(value) {
  var sourceValue = value == undefined || value == null ? '' : '' + value;
  var rawOptions = sourceValue.split('#');
  var answerOptions = [];
  var rawOption;
  var optionIndex;

  for (optionIndex = 0; optionIndex < rawOptions.length; optionIndex++) {
    rawOption = Trim(rawOptions[optionIndex]);
    if (rawOption != '') {
      answerOptions.push(rawOption);
    }
  }

  return answerOptions;
}

function addInputQuestionAnswer(questionTopElem, questionType, expectedAnswer) {
  var answerChild = questionTopElem.answers.AddChild();
  var conditionChild;

  answerChild.text = '';

  if (expectedAnswer == '') {
    return;
  }

  conditionChild = answerChild.conditions.AddChild();
  conditionChild.value = expectedAnswer;

  if (questionType == 'numerical_fill_in_blank') {
    conditionChild.grading_option_id = '=';
  } else {
    conditionChild.sentence_option_id = 'equal';
    conditionChild.case_sensitive = false;
  }
}

function getQuestionMatchPairs(value) {
  var sourceValue = value == undefined || value == null ? '' : '' + value;
  var parsedPairs;
  var matchPairs = [];
  var pair;
  var left;
  var right;

  if (sourceValue == '') {
    return matchPairs;
  }

  try {
    parsedPairs = ParseJson(sourceValue);
  } catch (error) {
    return matchPairs;
  }

  if (ObjectType(parsedPairs) !== 'JsArray') {
    return matchPairs;
  }

  for (pair in parsedPairs) {
    if (ObjectType(pair) !== 'JsObject') {
      return [];
    }
    left = pair.GetOptProperty('left');
    right = pair.GetOptProperty('right');
    left = IsEmptyValue(left) ? '' : Trim('' + left);
    right = IsEmptyValue(right) ? '' : Trim('' + right);

    if (left === '' || right === '') {
      return [];
    }
    matchPairs.push({ left: left, right: right });
  }

  return matchPairs;
}

function addMatchItemAnswer(questionTopElem, matchPair) {
  var answerChild = questionTopElem.answers.AddChild();
  var valueChild = answerChild.values.AddChild();

  answerChild.text = matchPair.left;
  valueChild.text = matchPair.right;
}

function uploadingQuestions(body) {
  var questions = getExcelRows(body);
  var codes = [];
  var existingMap = {};
  var processed = 0;
  var existingItems;
  var existingItem;
  var question;
  var code;
  var questionDoc;
  var questionTopElem;
  var questionType;
  var isInputQuestion;
  var matchSource;
  var matchPairs;
  var answerOptions;
  var answerIndex;
  var answerChild;
  var answerImage;
  var savedAnswerImages;
  var existingId;
  var location;
  var index;

  if (questions.length === 0) {
    throw HttpError({ code: 400, message: 'Добавьте строки с вопросами.' });
  }

  for (index = 0; index < questions.length; index++) {
    question = questions[index];
    code = ObjectType(question) === 'JsObject' ? question.GetOptProperty('code', '') : '';
    if (code === null || code === undefined || Trim('' + code) === '') {
      throw HttpError({ code: 400, message: 'Укажите код вопроса в строке ' + (index + 1) + '.' });
    }
    codes.push(SqlLiteral('' + code));
  }

  try {
    existingItems = selectAll('SELECT id, code FROM items WHERE code IN (' + codes.join(',') + ')');
    for (existingItem in existingItems) {
      existingMap.SetProperty('code:' + existingItem.code, OptInt(existingItem.id));
    }
  } catch (error) {
    log('Поиск существующих вопросов: ' + error, 'ERROR');
    throw HttpError({ code: 500, message: 'Не удалось проверить существующие вопросы. Загрузка не началась.' });
  }

  for (index = 0; index < questions.length; index++) {
    question = questions[index];
    code = '' + question.code;
    location = 'Строка ' + (index + 1) + ', код «' + code + '».';
    questionType = question.GetOptProperty('question_type');
    questionType = IsEmptyValue(questionType) ? '' : '' + questionType;
    matchSource = question.GetOptProperty('match_pairs', '');
    matchPairs = [];

    if (questionType === 'match_item' && !IsEmptyValue(matchSource)) {
      matchPairs = getQuestionMatchPairs(matchSource);
      if (matchPairs.length === 0) {
        throw HttpError({
          code: 400,
          message: 'Проверьте пары соответствий. ' + location
            + ' Сохранено до остановки: ' + processed + ' из ' + questions.length + '.'
        });
      }
    }

    try {
      answerOptions = getQuestionAnswerOptions(question.GetOptProperty('question_text', ''));
      isInputQuestion = isInputQuestionType(questionType);
      existingId = existingMap.GetOptProperty('code:' + code);
      savedAnswerImages = [];

      if (existingId) {
        questionDoc = tools.open_doc(existingId);
        questionTopElem = questionDoc.TopElem;
        if (!isInputQuestion && matchPairs.length === 0) {
          savedAnswerImages = saveAnswerImagesByPosition(questionTopElem.answers);
        }
        questionTopElem.answers.DeleteChildren('true');
      } else {
        questionDoc = OpenNewDoc('x-local://qti/qti_item.xmd');
        questionDoc.BindToDb(DefaultDb);
        questionTopElem = questionDoc.TopElem;
      }

      questionTopElem.code = code;
      questionTopElem.title = question.title;
      questionTopElem.type_id = questionType;
      questionTopElem.question_text = question.question;
      questionTopElem.question_points = question.score;
      questionTopElem.order = question.sequence_responses ? question.sequence_responses : 'Sequential';
      questionTopElem.duration = question.duration ? question.duration : null;
      questionTopElem.display_correct_answer = question.show_correct_answer ? question.show_correct_answer : 0;
      questionTopElem.comment = question.comment_question ? question.comment_question : '';
      questionTopElem.feedback_wrong = question.message_incorrect_answer ? question.message_incorrect_answer : '';
      questionTopElem.feedback_correct = question.message_correct_answer ? question.message_correct_answer : '';
      questionTopElem.max_attempts_num = question.number_attempts ? question.number_attempts : 1;

      if (question.instruction_question) {
        questionTopElem.objectives.candidate = question.instruction_question;
      }

      if (matchPairs.length > 0) {
        for (answerIndex = 0; answerIndex < matchPairs.length; answerIndex++) {
          addMatchItemAnswer(questionTopElem, matchPairs[answerIndex]);
        }
      } else if (isInputQuestion) {
        if (answerOptions.length === 0) {
          addInputQuestionAnswer(questionTopElem, questionType, '');
        } else {
          for (answerIndex = 0; answerIndex < answerOptions.length; answerIndex++) {
            addInputQuestionAnswer(questionTopElem, questionType, answerOptions[answerIndex]);
          }
        }
      } else {
        for (answerIndex = 0; answerIndex < answerOptions.length; answerIndex++) {
          answerChild = questionTopElem.answers.AddChild();
          answerChild.text = answerOptions[answerIndex];
          if (answerIndex < savedAnswerImages.length) {
            answerImage = savedAnswerImages[answerIndex];
            if (answerImage !== null) {
              answerChild.image.name = answerImage.name;
              answerChild.image.data = answerImage.data;
              answerChild.image.location = answerImage.location;
            }
          }
          if (questionType === 'order' || StrContains('#' + question.numbers_correct_answers + '#', '#' + (answerIndex + 1) + '#', false)) {
            answerChild.is_correct_answer = true;
          }
        }
      }

      questionDoc.Save();
      processed++;
      existingMap.SetProperty('code:' + code, questionDoc.DocID);
    } catch (error) {
      log('Сохранение вопроса. ' + location + ' ' + error, 'ERROR');
      throw HttpError({
        code: 500,
        message: 'Не удалось сохранить вопрос. ' + location
          + ' Сохранено до остановки: ' + processed + ' из ' + questions.length + '.'
      });
    }
  }

  return {
    success: true,
    code: 201,
    message: 'Все вопросы успешно сохранены.',
    counterPersons: processed
  };
}

function getQuestionDate(body, field, fallback) {
  var value = body.GetOptProperty(field, '');
  if (value === '') {
    return StrXmlDate(fallback, false);
  }

  var date = OptDate(value);
  if (date == undefined || StrXmlDate(date, false) != value) {
    throw HttpError({ code: 400, message: 'Укажите дату в формате ГГГГ-ММ-ДД.' });
  }
  return value;
}

function getRecentQuestions(body) {
  var today = Date();
  var firstDay = DateOffset(today, (1 - CONFIG.QUESTION_HISTORY_DAYS) * 86400);
  var dateFrom = getQuestionDate(body, 'dateFrom', firstDay);
  var dateTo = getQuestionDate(body, 'dateTo', today);

  if (dateFrom > dateTo) {
    throw HttpError({ code: 400, message: 'Начальная дата должна быть не позже конечной.' });
  }

  return selectAll("
    SELECT i.id, i.code, i.title, i.type_id, i.question_points,
      CONVERT(varchar(10), d.created, 104) AS creation_date
    FROM items i
    INNER JOIN item d ON d.id = i.id
    WHERE CONVERT(date, d.created) BETWEEN CONVERT(date, " + SqlLiteral(dateFrom) + ", 23)
      AND CONVERT(date, " + SqlLiteral(dateTo) + ", 23)
    ORDER BY d.created DESC, i.id DESC
  ");
}

/**
 * Настраивает тип QTI-плеера и связанные с ним системные визуальные параметры.
 * Соответствует обработчику поля «Тип QTI-плеера» штатной карточки теста.
 */
function setAssessmentPlayerType(assessmentTopElem, playerType) {
  assessmentTopElem.player.type = playerType;
  assessmentTopElem.view_templates.css.wvars.Clear();

  if (playerType === 'v3') {
    assessmentTopElem.view_templates.css.custom_web_template_id = 6408782421228602543;
    tools_web.set_web_params(
      assessmentTopElem.view_templates.css.wvars,
      OpenDoc(UrlFromDocID(6408782421228602543)).TopElem.wvars,
      false
    );
  } else if (playerType === 'v4') {
    assessmentTopElem.view_templates.css.custom_web_template_id = 7164787964348148432;
    tools_web.set_web_params(
      assessmentTopElem.view_templates.css.wvars,
      OpenDoc(UrlFromDocID(7164787964348148432)).TopElem.wvars,
      false
    );
  }
}

/**
 * Помещает опубликованный тест в указанную категорию.
 */
function setAssessmentCategory(assessmentDoc, categoryId) {
  assessmentDoc.TopElem.role_id.Clear();
  assessmentDoc.TopElem.role_id.ObtainByValue(categoryId);
  assessmentDoc.Save();
}

/**
 * Проверяет, что код теста состоит из латинских букв, цифр, дефиса и нижнего подчёркивания.
 */
function isAssessmentCodeValid(code) {
  var charIndex;
  var charCodes;
  var charCode;

  if (code === '') {
    return false;
  }

  charCodes = StrToCharCodesArray(code);

  for (charIndex = 0; charIndex < charCodes.length; charIndex++) {
    charCode = charCodes[charIndex];

    if (
      !(
        (charCode >= 48 && charCode <= 57) ||
        (charCode >= 65 && charCode <= 90) ||
        (charCode >= 97 && charCode <= 122) ||
        charCode === 45 ||
        charCode === 95
      )
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Создаёт тест с разделами, назначает вопросы и публикует его штатным способом.
 */
function createAssessment(body) {
  var code = Trim('' + body.GetOptProperty('code', ''));
  var title = Trim('' + body.GetOptProperty('title', ''));
  var playerType = '' + body.GetOptProperty('playerType', 'v3');
  var duration = OptInt(body.GetOptProperty('duration', 0), 0);
  var durationDays = OptInt(body.GetOptProperty('durationDays', 0), 0);
  var attemptsNum = OptInt(body.GetOptProperty('attemptsNum', 1), 1);
  var passingScore = OptInt(body.GetOptProperty('passingScore', 0), 0);
  var maxScore = OptReal(body.GetOptProperty('maxScore', 0), 0);
  var isOpen = body.GetOptProperty('isOpen', false) === true;
  var displayResultReport = body.GetOptProperty('displayResultReport', false) === true;
  var displayResult = body.GetOptProperty('displayResult', false) === true;
  var showFeedback = body.GetOptProperty('showFeedback', true) !== false;
  var showUnfinishedScore = body.GetOptProperty('showUnfinishedScore', false) === true;
  var rawSections = body.GetOptProperty('sections', []);
  var sectionDefinitions = [];
  var questionIds = [];
  var questions;
  var assessmentDoc;
  var assessmentTopElem;
  var section;
  var sectionItem;
  var rawSection;
  var rawQuestionIds;
  var sectionQuestionIds;
  var sectionDefinition;
  var sectionCode;
  var sectionTitle;
  var sectionDuration;
  var sectionPassingScore;
  var sectionOrder;
  var sectionSelectionType;
  var sectionSelectionNum;
  var questionId;
  var isDuplicate;
  var isQuestionFound;
  var publishResult;
  var publishErrorText;
  var duplicateAssessments;
  var i;
  var j;
  var k;
  var m;

  if (code === '') {
    throw HttpError({ code: 400, message: 'Укажите код теста.' });
  }

  if (!isAssessmentCodeValid(code)) {
    throw HttpError({
      code: 400,
      message: 'Код теста может содержать английские буквы, цифры, дефис и нижнее подчёркивание без пробелов.'
    });
  }

  if (title === '') {
    throw HttpError({ code: 400, message: 'Укажите название теста.' });
  }

  duplicateAssessments = selectAll(
    "SELECT id FROM assessments WHERE code = " + XQueryLiteral(code)
  );

  if (duplicateAssessments.length > 0) {
    throw HttpError({ code: 400, message: 'Тест с таким кодом уже существует.' });
  }

  if (duration <= 0 || duration > 1440) {
    throw HttpError({
      code: 400,
      message: 'Продолжительность теста должна быть от 1 до 1440 минут.'
    });
  }

  if (
    durationDays < 0 ||
    attemptsNum < 1 ||
    attemptsNum > 99 ||
    passingScore < 0 ||
    maxScore < 0 ||
    (maxScore > 0 && passingScore > maxScore)
  ) {
    throw HttpError({ code: 400, message: 'Проверьте настройки прохождения теста.' });
  }

  if (playerType !== 'v3' && playerType !== 'v4') {
    playerType = 'v3';
  }

  if (rawSections.length === 0) {
    throw HttpError({ code: 400, message: 'Добавьте хотя бы один раздел теста.' });
  }

  for (i = 0; i < rawSections.length; i++) {
    rawSection = rawSections[i];
    sectionCode = Trim('' + rawSection.GetOptProperty('code', ''));
    sectionTitle = Trim('' + rawSection.GetOptProperty('title', ''));
    sectionDuration = OptInt(rawSection.GetOptProperty('duration', 0), 0);
    sectionPassingScore = OptInt(rawSection.GetOptProperty('passingScore', 0), 0);
    sectionOrder = '' + rawSection.GetOptProperty('order', 'Sequential');
    sectionSelectionType = '' + rawSection.GetOptProperty('selectionType', 'all');
    sectionSelectionNum = OptInt(rawSection.GetOptProperty('selectionNum', 0), 0);
    rawQuestionIds = rawSection.GetOptProperty('questionIds', []);
    sectionQuestionIds = [];

    if (sectionCode === '') {
      sectionCode = '' + (i + 1);
    }

    if (sectionTitle === '') {
      throw HttpError({ code: 400, message: 'Укажите название каждого раздела.' });
    }

    if (sectionDuration < 0 || sectionDuration > 1440 || sectionPassingScore < 0) {
      throw HttpError({ code: 400, message: 'Проверьте настройки разделов теста.' });
    }

    if (sectionOrder !== 'Sequential' && sectionOrder !== 'Random') {
      sectionOrder = 'Sequential';
    }

    if (sectionSelectionType !== 'all' && sectionSelectionType !== 'num_generate') {
      sectionSelectionType = 'all';
    }

    for (j = 0; j < sectionDefinitions.length; j++) {
      if (sectionDefinitions[j].code === sectionCode) {
        throw HttpError({ code: 400, message: 'Коды разделов не должны повторяться.' });
      }
    }

    for (j = 0; j < rawQuestionIds.length; j++) {
      questionId = OptInt(rawQuestionIds[j], 0);
      isDuplicate = false;

      if (questionId === 0) {
        continue;
      }

      for (k = 0; k < sectionQuestionIds.length; k++) {
        if (sectionQuestionIds[k] == questionId) {
          isDuplicate = true;
          break;
        }
      }

      for (k = 0; k < questionIds.length; k++) {
        if (questionIds[k] == questionId) {
          isDuplicate = true;
          break;
        }
      }

      if (isDuplicate) {
        throw HttpError({
          code: 400,
          message: 'Один вопрос нельзя добавить в несколько разделов.'
        });
      }

      sectionQuestionIds.push(questionId);
      questionIds.push(questionId);
    }

    if (sectionQuestionIds.length === 0) {
      throw HttpError({
        code: 400,
        message: 'Добавьте хотя бы один вопрос в каждый раздел.'
      });
    }

    if (
      sectionSelectionType === 'num_generate' &&
      (sectionSelectionNum < 1 || sectionSelectionNum > sectionQuestionIds.length)
    ) {
      throw HttpError({
        code: 400,
        message: 'Проверьте число случайно выбираемых вопросов в разделах.'
      });
    }

    sectionDefinitions.push({
      code: sectionCode,
      title: sectionTitle,
      duration: sectionDuration,
      passingScore: sectionPassingScore,
      order: sectionOrder,
      selectionType: sectionSelectionType,
      selectionNum: sectionSelectionNum,
      questionIds: sectionQuestionIds
    });
  }

  questions = selectAll(
    "SELECT i.id, i.title, i.question_points " +
    "FROM items i " +
    "WHERE i.id IN (" + questionIds.join(',') + ") " +
    "ORDER BY i.id DESC"
  );

  if (questions.length !== questionIds.length) {
    throw HttpError({
      code: 400,
      message: 'Часть вопросов недоступна: обновите список и выберите их заново.'
    });
  }

  assessmentDoc = OpenNewDoc('x-local://qti/qti_assessment.xmd');
  assessmentDoc.BindToDb(DefaultDb);
  assessmentTopElem = assessmentDoc.TopElem;
  assessmentTopElem.code = code;
  assessmentTopElem.title = title;
  assessmentTopElem.status = 'publish';
  assessmentTopElem.duration = duration;
  assessmentTopElem.attempts_num = attemptsNum;
  assessmentTopElem.passing_score = passingScore;
  assessmentTopElem.is_open = isOpen;
  assessmentTopElem.display_result_report = displayResultReport;
  assessmentTopElem.display_result = displayResult;
  assessmentTopElem.not_display_feedback = !showFeedback;
  assessmentTopElem.not_display_unfinished_score = !showUnfinishedScore;
  assessmentTopElem.custom_elems.ObtainChildByKey(CONFIG.MAX_SCORE_CUSTOM_FIELD_CODE).value = maxScore;

  if (durationDays > 0) {
    assessmentTopElem.duration_days = durationDays;
  }

  setAssessmentPlayerType(assessmentTopElem, playerType);

  for (i = 0; i < sectionDefinitions.length; i++) {
    sectionDefinition = sectionDefinitions[i];
    section = assessmentTopElem.sections.AddChild();
    section.code = sectionDefinition.code;
    section.title = sectionDefinition.title;
    section.duration = sectionDefinition.duration;
    section.passing_score = sectionDefinition.passingScore;
    section.selection_ordering.order = sectionDefinition.order;
    section.selection_ordering.select_id = sectionDefinition.selectionType;

    if (sectionDefinition.selectionType === 'num_generate') {
      section.selection_ordering.select_num = sectionDefinition.selectionNum;
    }

    for (j = 0; j < sectionDefinition.questionIds.length; j++) {
      questionId = sectionDefinition.questionIds[j];
      isQuestionFound = false;

      for (k = 0; k < questions.length; k++) {
        if (questions[k].id == questionId) {
          sectionItem = section.items.AddChild();
          sectionItem.id = questions[k].id;
          sectionItem.title = questions[k].title;
          sectionItem.question_points = questions[k].question_points;
          isQuestionFound = true;
          break;
        }
      }

      if (!isQuestionFound) {
        throw HttpError({
          code: 400,
          message: 'Не удалось найти вопрос для добавления в раздел.'
        });
      }
    }
  }

  assessmentDoc.Save();
  try {
    publishResult = qti_tools.pulish_assessment(assessmentDoc.DocID);
    if (publishResult == undefined || OptInt(publishResult.error, 1) !== 0) {
      publishErrorText = publishResult == undefined ? 'пустой ответ' : '' + publishResult.error_text;
      throw new Error(publishErrorText);
    }
  } catch (publishError) {
    log('Публикация теста ' + assessmentDoc.DocID + ': ' + publishError, 'ERROR');
    throw HttpError({
      code: 500,
      message: 'Тест сохранён, но публикация не подтверждена. ID ' + assessmentDoc.DocID + '.'
    });
  }

  try {
    setAssessmentCategory(assessmentDoc, CONFIG.ASSESSMENT_CATEGORY_ID);
  } catch (categoryError) {
    log('Категория теста ' + assessmentDoc.DocID + ': ' + categoryError, 'ERROR');
    throw HttpError({
      code: 500,
      message: 'Тест создан и опубликован. Не удалось поместить его в целевую категорию. ID ' + assessmentDoc.DocID + '.'
    });
  }

  return {
    success: true,
    code: 201,
    message: 'Тест успешно создан и опубликован.',
    assessmentId: '' + assessmentDoc.DocID,
    assessmentCode: '' + assessmentTopElem.code,
    questionCount: questions.length,
    published: true
  };
}

function addToGroup(body) {
  var selectedGroup = OptInt(body.currentGroup.id)
  var selectedUser = body.selectedUser
  var excelData = getExcelRows(body)

  var responseObj = {
    success: true,
    code: 201,
    message: "Все сотрудники успешно добавлены",
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: []
  }

  var persons = findRightPersons(excelData, responseObj, false);
  var gr = tools.open_doc(selectedGroup);
  var rightPerson;

  if (excelData.length > 0) {
    for(var i = 0; i < excelData.length; i++) {
      rightPerson = persons[i];
  
      if (rightPerson === null) {
        continue;
      }
  
      gr.TopElem.collaborators.ObtainChildByKey(rightPerson.id);
      responseObj.counterPersons++
    }
  } else {
      gr.TopElem.collaborators.ObtainChildByKey(OptInt(selectedUser.id));
      responseObj.counterPersons++
  }

  gr.Save();

  if(responseObj.notFoundPersons.length > 0 || responseObj.dublicatePersons.length > 0) {
    responseObj.success = false
    responseObj.code = 101
    responseObj.message = "Добавлено " + responseObj.counterPersons + " сотрудников, есть ошибки"
  }

  return responseObj;
}
function deletePersonFromGroup(body) {
  var responseObj = {
    success: true,
    code: 200,
    message: "Все сотрудники успешно удалены",
    counterPersons: 0,
    notProcessed: []
  }
  try {
    var selectedGroup = OptInt(body.currentGroup.id)
    var personsArray = body.selectedUsers

    var groupDoc = tools.open_doc(selectedGroup)

    for(person in personsArray) {
      try {
        groupDoc.TopElem.collaborators.DeleteOptChildByKey(OptInt(person.id))
        responseObj.counterPersons++
      } catch (error) {
        responseObj.notProcessed.push(person.fullname)
      }
    }
    groupDoc.Save()

    if (responseObj.notProcessed.length > 0) {
      responseObj.success = false
      responseObj.code = 101
      responseObj.message = "Удалено " + responseObj.counterPersons + " из " + personsArray.length + " сотрудников, есть ошибки"
    }
  } catch (error) {
    responseObj.success = false
    responseObj.code = 500
    responseObj.message = "Ошибка при выполнении операции"
    log('Удаление сотрудников из группы: ' + error, 'ERROR');
  }
  return responseObj
}
function moveToGroup(body) {
  var responseObj = {
    success: true,
    code: 200,
    message: "Все сотрудники успешно перемещены",
    counterPersons: 0,
    notProcessed: []
  }

  try {
    var selectedGroup = OptInt(body.currentGroup.id)
    var personsArray = body.selectedUsers
    var targetGroup = OptInt(body.targetGroup.id)

    var selectedGroupDoc = tools.open_doc(selectedGroup)
    var targetGroupDoc = tools.open_doc(targetGroup)

    for(person in personsArray) {
      try {
        selectedGroupDoc.TopElem.collaborators.DeleteOptChildByKey(OptInt(person.id))
        targetGroupDoc.TopElem.collaborators.ObtainChildByKey(person.id);
        responseObj.counterPersons++
      } catch (error) {
        responseObj.notProcessed.push(person.fullname)
      }
    }

    selectedGroupDoc.Save()
    targetGroupDoc.Save()

    if (responseObj.notProcessed.length > 0) {
      responseObj.success = false
      responseObj.code = 101
      responseObj.message = "Перемещено " + responseObj.counterPersons + " из " + personsArray.length + " сотрудников, есть ошибки"
    }
  } catch (error) {
    responseObj.success = false
    responseObj.code = 500
    responseObj.message = "Ошибка при выполнении операции или открытии документа"
    log('Перемещение сотрудников между группами: ' + error, 'ERROR');
  }
  return responseObj
}
function installLeader(body) {
  var responseObj = {
    success: true,
    code: 200,
    message: "Руководитель успешно установлен",
    counterPersons: 0,
    notProcessed: []
  }
  var bossTypeId = OptInt("6148914691236517290")

  try {
    var selectedGroup = OptInt(body.currentGroup.id)
    var selectedLeadId = OptInt(body.selectedUser.id)
    var selectedGroupDoc = tools.open_doc(selectedGroup)
    var arrayGroupColl = selectedGroupDoc.TopElem.collaborators
    var docCollaborator
    var teDocCollaborator
    var funcManagers
    var leadId

    for(collaborator in arrayGroupColl) {
      docCollaborator = tools.open_doc(collaborator.collaborator_id)
      teDocCollaborator = docCollaborator.TopElem
      funcManagers = teDocCollaborator.func_managers
      funcManagers.DeleteChildren("This.boss_type_id == " + bossTypeId)
      docCollaborator.Save()
    }
    for(collaborator in arrayGroupColl) {
      docCollaborator = tools.open_doc(collaborator.collaborator_id)
      teDocCollaborator = docCollaborator.TopElem
      funcManagers = teDocCollaborator.func_managers

      leadId = funcManagers.ObtainChildByKey(selectedLeadId)
      tools.common_filling('collaborator', leadId, selectedLeadId)
      leadId.boss_type_id = bossTypeId
      docCollaborator.Save()
      responseObj.counterPersons++
    }

  } catch (error) {
    responseObj.success = false
    responseObj.code = 500
    responseObj.message = "Ошибка при выполнении операции или открытии документа"
    log('Установка руководителя группы: ' + error, 'ERROR');
  }

  return responseObj
}

function rewardsUpdate(body) {
  var excelData = getExcelRows(body)
  var resultObj = {
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: []
  }

  var persons = findRightPersons(excelData, resultObj, false);
  var rightPerson;

  for (var i = 0; i < excelData.length; i++) {
    rightPerson = persons[i];

    if (rightPerson === null) {
      continue;
    }

    col_doc=tools.open_doc(rightPerson.id)
    col_te=col_doc.TopElem
    if(!IsEmptyValue(excelData[i].chick)) {
      col_te.custom_elems.ObtainChildByKey('mentor_award_chick').value = excelData[i].chick
    }
    if(!IsEmptyValue(excelData[i].owl)) {
      col_te.custom_elems.ObtainChildByKey('mentor_award_owl').value = excelData[i].owl
    }
    col_doc.Save()

    resultObj.counterPersons++
  }

  return resultObj;
}

function mentorsProfileUpdate(body) {
  var excelData = getExcelRows(body)
  var resultObj = {
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: []
  }

  var persons = findRightPersons(excelData, resultObj, false);
  var rightPerson;

  for (var i = 0; i < excelData.length; i++) {
    rightPerson = persons[i];

    if (rightPerson === null) {
      continue;
    }

    col_doc=tools.open_doc(rightPerson.id)
    col_te=col_doc.TopElem
    col_te.custom_elems.ObtainChildByKey('selection_procedure').value = excelData[i].mentor
    col_doc.Save()
    resultObj.counterPersons++
  }
  return resultObj;
}

function checkMentorsData(body) {
  var excelData = getExcelRows(body)
  var resultObj = {
    success: true,
    code: 200,
    message: "Проверка выполнена",
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: [],
    rows: []
  }
  var conditions = [];
  var oMentor;

  if (excelData.length === 0) {
    return resultObj;
  }

  for (oMentor in excelData) {
    conditions.push(
      "(c.fullname = " + sqlText(oMentor.mentor) +
      " AND c.position_name = " + sqlText(oMentor.mentor_position_name) + ")"
    );
  }

  var whereClause = conditions.join(" OR ");    

  try {
    var sqlStr = "\
      SELECT\
        c.fullname,\
        c.position_name,\
        LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"mentor_award_chick\"])[1]/value', 'varchar(100)'), 10) AS mentor_award_chick,\
        LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"mentor_award_owl\"])[1]/value', 'varchar(100)'), 10) AS mentor_award_owl,\
        LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"selection_procedure\"])[1]/value', 'varchar(100)'), 10) AS selection_procedure\
      FROM\
        collaborators c\
      LEFT JOIN\
        collaborator cc\
      ON\
        c.id = cc.id\
      WHERE " + whereClause
    var mentorsData = selectAll(sqlStr)

  } catch (error) {
    log('Запрос данных наставников: ' + error, 'ERROR');
    throw HttpError({ code: 500, message: 'Не удалось получить данные наставников.' });
  }

  try {
    var foundMentors = mentorsData;
    var foundMap = new Object();
    var mentorKey
    var frontMentorKey
    
    for (foundMentorsItem in foundMentors) {
      mentorKey = foundMentorsItem.fullname + '|' + foundMentorsItem.position_name;
      foundMap[mentorKey] = foundMentorsItem;
    }

    for (excelMentor in excelData) {
      frontMentorKey = excelMentor.mentor + '|' + excelMentor.mentor_position_name;
      if (!foundMap.HasProperty(frontMentorKey)) {
        resultObj.notFoundPersons.push({
          mentor: excelMentor.mentor,
          mentor_position_name: excelMentor.mentor_position_name,
        });
      }
    }

  } catch (error) {
    log('Сопоставление наставников: ' + error, 'ERROR');
    throw HttpError({ code: 500, message: 'Не удалось сопоставить данные наставников.' });
  }

  resultObj.rows = mentorsData;

  resultObj.counterPersons = excelData.length - resultObj.notFoundPersons.length

  return resultObj;
}

function assignAdaptation(body) {
  var resultObj = {
    countCreateAdapt: 0,
    notFoundPersons: [],
    dublicatePersons: [],
    notFoundProgramm: [],
    haveAProgramm: [],
    haventPosDate: []
  }
  var aProgramChoice = ["position_common", "position_family", "subdivision_group"]
  var excelData = getExcelRows(body)
  var xarrCollaborators = []
  var xarrPositions = new Array();
  var xarrPositionCommons = new Array();
  var arrPositionFamilyIds = new Array();
  var arrObjectRequiraments = new Array();
  var xarrSubdivisionGroups = new Array();
  var xarrObjectRequiraments = new Array();
  var days_for_check = 20; // Проверять, была ли адаптация за последние N дней
  var sAdaptationType = "ext";
  var dStartDate = DateNewTime(Date(body.startDate), 0, 0, 0);
  var aTutors = [4, 5]
  var int_hire_date_days = 20; // кол-во дней с даты приема
  var int_position_date_days = 20; // кол-во дней с даты вступления в должность
  var aSendTypes = [1, 2, 3];
  var iPersonNotificationID = OptInt("7146169092266397766"); 
  var iTutorNotificationID = OptInt("7146169629248269491");
  var iBossNomailNotificationID = OptInt("6992442901426592165");
  var iAdminNobossNotificationID = OptInt("6993074572807339018");
  var iTutorAppointmentNotificationID = OptInt("6993074572807339059");
  var iBossTutorNomailNotificationID = OptInt("6993074572807339106");

  var iGroupSuperviserID = OptInt(getParam("group_superviser"));
  var iGroupAdminsID = OptInt(getParam("admin_adaptation_group"));
  var INT_GROUP_SALES = OptInt(getParam("int_group_sales_id"));
  var INT_GROUP_NOT_SALES = OptInt(getParam("int_group_not_sales_id"));
  var INT_GROUP_LOGIST = OptInt(getParam('int_group_logist_id'));
  var INT_GROUP_LOGIST_CUD = OptInt(getParam('int_group_logist_cud_id'));

  function getSuperviser(subdivision_id) {
    var managers = XQuery("sql:
      WITH RecursiveCTE AS (
          SELECT 
            id, 
            name, 
            parent_object_id
          FROM 
            subdivisions
          WHERE 
            id = "+subdivision_id+"
      
          UNION ALL
      
          SELECT 
            s.id, 
            s.name, 
            s.parent_object_id
          FROM 
            subdivisions s
          INNER JOIN 
            RecursiveCTE rcte ON s.id = rcte.parent_object_id
      )
      SELECT 
        rcte.id AS subdivision_id,
        rcte.name AS subdivision_name,
        rcte.parent_object_id,
        m.value('(./person_id)[1]', 'varchar(max)') person_id,
        m.value('(./person_fullname)[1]', 'varchar(max)') person_fullname,
        m.value('(./boss_type_id)[1]', 'varchar(max)') boss_type_id
      FROM 
        RecursiveCTE rcte
      JOIN 
        subdivision s ON s.id = rcte.id
      OUTER APPLY 
        s.data.nodes('subdivision/func_managers/func_manager') AS managers(m); 
      ")

      var superviserType = OptInt("7105332651422086498");

      for (manager in managers) {
          if (String(manager.boss_type_id) == String(superviserType)) {
              return manager.person_id;
          }
      }
      return undefined;
  }

  function getPersonFromGroup(group_id) {
    var query = ArraySelectAll(XQuery("sql:
    SELECT
    cols.id,   
        cols.fullname,
        cols.position_id,
        cols.position_name,
        cols.position_parent_id,
        cols.position_parent_name,
        cols.org_id,
        cols.org_name
    FROM group_collaborators gc
    JOIN collaborators cols ON cols.id = gc.collaborator_id
    WHERE gc.group_id = "+group_id+""))
    return query;
  }

  var persons = findRightPersons(excelData, resultObj, true);
  var rightPerson;

  for (rightPerson in persons) {

    if (rightPerson === null) {
      continue;
    }
    xarrCollaborators.push(rightPerson);
  }

  if (xarrCollaborators.length === 0) {
    return resultObj;
  }

  if (ArrayOptFind(aProgramChoice, "This == 'position_common' || This == 'position_family'") != undefined) {
		xarrPositions = XQuery("for $elem_qc in positions where MatchSome( $elem_qc/id, ( " + ArrayMerge(xarrCollaborators, "This.position_id", ",") + " ) ) return $elem_qc/Fields('id','position_common_id','position_family_id')");

		if (ArrayOptFind(xarrPositions, "This.position_common_id.HasValue") != undefined) {
			xarrPositionCommons = XQuery("for $elem_qc in position_commons where MatchSome( $elem_qc/id, ( " + ArrayMerge(ArraySelect(ArraySelectDistinct(xarrPositions, "This.position_common_id"), "This.position_common_id.HasValue"), "This.position_common_id", ",") + " ) ) return $elem_qc/Fields('id','position_familys')");
		}

		if (ArrayOptFind(aProgramChoice, "This == 'position_common'") != undefined) {
			arrObjectRequiraments = ArrayExtractKeys(xarrPositionCommons, "id");
		}

		if (ArrayOptFind(aProgramChoice, "This == 'position_family'") != undefined) {
			if (ArrayOptFind(xarrPositions, "This.position_family_id.HasValue") != undefined) {
				arrPositionFamilyIds = ArrayExtractKeys(ArraySelect(ArraySelectDistinct(xarrPositions, "This.position_family_id"), "This.position_family_id.HasValue"), "position_family_id");
			}

			if (ArrayOptFind(xarrPositionCommons, "This.position_familys.HasValue") != undefined) {
				for (_pc in ArraySelect(xarrPositionCommons, "This.position_familys.HasValue")) {
					arrPositionFamilyIds = ArrayUnion(arrPositionFamilyIds, ArrayExtract(String(_pc.position_familys).split(";"), "OptInt( This )"));
				}
				arrPositionFamilyIds = ArraySelectDistinct(arrPositionFamilyIds, "This");
			}
			arrObjectRequiraments = ArrayUnion(arrObjectRequiraments, arrPositionFamilyIds);
		}
	}

	if (ArrayOptFind(aProgramChoice, "This == 'subdivision_group'") != undefined) {
		xarrSubdivisionGroups = XQuery("for $elem_qc in subdivision_group_subdivisions where MatchSome( $elem_qc/subdivision_id, ( " + ArrayMerge(ArraySelect(ArraySelectDistinct(xarrCollaborators, "This.position_parent_id"), "This.position_parent_id.HasValue"), "This.position_parent_id", ",") + " ) ) return $elem_qc/Fields('subdivision_id','subdivision_group_id')");

		if (ArrayOptFirstElem(xarrSubdivisionGroups) != undefined) {
			arrObjectRequiraments = ArrayUnion(arrObjectRequiraments, ArrayExtractKeys(ArraySelectDistinct(xarrSubdivisionGroups, "subdivision_group_id"), "subdivision_group_id"));
		}
	}

	if (ArrayOptFirstElem(arrObjectRequiraments) != undefined) {
		xarrObjectRequiraments = XQuery("for $elem in object_requirements where MatchSome( $elem/object_id, ( " + ArrayMerge(arrObjectRequiraments, "This", ",") + " ) ) and $elem/requirement_object_type = 'typical_development_program' return $elem/Fields('object_id','additional_param','requirement_object_id')");
	}

	var xarrAdaptations = XQuery("for $elem_qc in career_reserves where MatchSome( $elem_qc/person_id, ( " + ArrayMerge(xarrCollaborators, "This.id", ",") + " ) ) return $elem_qc/Fields('id','person_id','position_type','status','start_date')");
	xarrAdaptations = ArraySelectByKey(xarrAdaptations, "adaptation", "position_type");
	var docCollaborator, arrTempObjectRequiramentIds, arrTempObjectRequirements, catAdaptation, docAdaptation, iAdaptationID, isHireDateEmpty, isPositionDateEmpty;
	var catPosition = null;
	var iCountCreated = 0;
	var catPositionCommon = null;
	var catTutorBossType = ArrayOptFirstElem(XQuery("for $elem in boss_types where $elem/code = 'talent_pool_tutor' return $elem"));
	var catDirectBossType = ArrayOptFirstElem(XQuery("for $elem in boss_types where $elem/code = 'main' return $elem"));
	var catSuperviserBossType = ArrayOptFirstElem(XQuery("for $elem in boss_types where $elem/code = 'superviser_tutor' return $elem"));
	var catAdministratorBossType = ArrayOptFirstElem(XQuery("for $elem in boss_types where $elem/code = 'talent_pool_administrator' return $elem"));

	for (_col in xarrCollaborators) {
		try {
			docCollaborator = tools.open_doc(_col.id);

			if (docCollaborator == undefined) continue;

			catPosition = null;
			catPositionCommon = null;
			arrTempObjectRequiramentIds = new Array();

			isHireDateEmpty = IsEmptyValue(RValue(docCollaborator.TopElem.hire_date));
			isPositionDateEmpty = IsEmptyValue(RValue(docCollaborator.TopElem.position_date));

			if (isHireDateEmpty || isPositionDateEmpty) {
				log("У сотрудника [" + _col.id + "] отсутствуют поля 'Дата найма' И/ИЛИ 'Дата встпуления в должность'. Адапатция не будет назначена");
        resultObj.haventPosDate.push(String(_col.fullname))
				continue;
			}

			for (_pc in aProgramChoice) {
				switch (_pc) {
					case "position_common":
						if (catPosition == null) {
							catPosition = ArrayOptFindByKey(xarrPositions, _col.position_id, "id");
						}
						if (catPosition == undefined || !catPosition.position_common_id.HasValue) {
							continue;
						}

						if (catPositionCommon == null) {

							catPositionCommon = ArrayOptFindByKey(xarrPositionCommons, catPosition.position_common_id, "id");
						}

						if (catPositionCommon == undefined) {
							continue;
						}
						arrTempObjectRequiramentIds.push(catPositionCommon.id.Value);
						break;

					case "position_family":
						if (catPosition == null) {
							catPosition = ArrayOptFindByKey(xarrPositions, _col.position_id, "id");
						}
						if (catPosition == undefined || !catPosition.position_common_id.HasValue) {
							continue;
						}
						if (catPosition.position_family_id.HasValue) {
							arrTempObjectRequiramentIds.push(catPosition.position_family_id);
						}
						if (!catPosition.position_common_id.HasValue) {
							continue;
						}
						if (catPositionCommon == null) {
							catPositionCommon = ArrayOptFindByKey(xarrPositionCommons, catPosition.position_common_id, "id");
						}
						if (catPositionCommon == undefined || !catPositionCommon.position_familys.HasValue) {
							continue;
						}
						arrTempObjectRequiramentIds = ArrayUnion(arrTempObjectRequiramentIds, ArrayExtract(String(catPositionCommon.position_familys).split(";"), "OptInt( This )"));

						break;

					case "subdivision_group":
						if (_col.position_parent_id.HasValue) {
							arrTempObjectRequiramentIds = ArrayUnion(arrTempObjectRequiramentIds, ArrayExtractKeys(ArraySelectByKey(xarrSubdivisionGroups, _col.position_parent_id, "subdivision_id"), "subdivision_group_id"));
						}
						break;
				}
			}

			if (ArrayOptFirstElem(arrTempObjectRequiramentIds) == undefined) {
				log("Автоматическое назначение адаптаций - для сотрудника " + _col.id + " не найдено типовых программ для назначения")
        resultObj.notFoundProgramm.push(String(_col.fullname))
				continue;
			}
			arrTempObjectRequirements = ArrayIntersect(xarrObjectRequiraments, arrTempObjectRequiramentIds, "This.object_id", "This");
			arrTempObjectRequirements = ArraySelect(arrTempObjectRequirements, "This.additional_param == sAdaptationType || This.additional_param == 'any'");
			if (ArrayOptFirstElem(arrTempObjectRequirements) == undefined) {
				log("Автоматическое назначение адаптаций - для сотрудника " + _col.id + " не найдено типовых программ для назначения")
        resultObj.notFoundProgramm.push(String(_col.fullname))
				continue;
			}
			arrTempObjectRequirements = ArraySelectDistinct(arrTempObjectRequirements, "This.requirement_object_id");

			docAdaptation = null;
			catAdaptation = {}
			allAdapts = ArraySelectByKey(xarrAdaptations, _col.id, "person_id");
			hasRecentAdaptation = false;

			if (ArrayCount(allAdapts) > 0) {
				currentDate = Date();
        resultObj.haveAProgramm.push(String(_col.fullname))
				for (elem in allAdapts) {
					if (days_for_check > 0 && elem.start_date.HasValue) {
						daysDiff = (DateToRawSeconds(currentDate) - DateToRawSeconds(elem.start_date)) / 86400;
						if (daysDiff <= days_for_check) {
							hasRecentAdaptation = true;
							break;
						}
					}

					if (elem.status.Value == 'active') {
						catAdaptation.status = 'active';
						catAdaptation.id = elem.id;
					}
				}
			}

			if (hasRecentAdaptation) {
				log("У сотрудника " + _col.id + " есть адаптации за последние " + days_for_check + " дней. Адаптация не будет назначена.");
        // resultObj.haveAProgramm.push(String(_col.fullname))
				continue;
			}

			if (!catAdaptation.HasProperty('status')) {
				catAdaptation = undefined;
			}

			if (catAdaptation == undefined) {
				docAdaptation = OpenNewDoc('x-local://wtv/wtv_career_reserve.xmd');
				docAdaptation.BindToDb();
				docAdaptation.TopElem.person_id = _col.id;
				docAdaptation.TopElem.status = 'active';
				tools.common_filling('collaborator', docAdaptation.TopElem, _col.id, docCollaborator.TopElem);
				docAdaptation.TopElem.start_date = dStartDate;
				docAdaptation.TopElem.readiness_percent = 0;
				docAdaptation.TopElem.position_type = "adaptation";
				docAdaptation.TopElem.position_name = docCollaborator.TopElem.position_name;
				docAdaptation.TopElem.subdivision_id = docCollaborator.TopElem.position_parent_id;
				docAdaptation.TopElem.autocalculate_readiness_percent = false;

				// Назначение наставников 1С
				try {
					if (ArrayOptFind(aTutors, "This == 4") != undefined) {
						oDirectBoss = tools.get_uni_user_boss(docCollaborator.TopElem)
						directTutor = ArrayOptFind(docCollaborator.TopElem.func_managers, "This.boss_type_id == " + catTutorBossType.id)

						if (oDirectBoss != undefined && oDirectBoss.id) {
							adaptationDirectBoss = docAdaptation.TopElem.tutors.ObtainChildByKey(oDirectBoss.id);
							tools.common_filling('collaborator', adaptationDirectBoss, oDirectBoss.id);
							if (catDirectBossType != undefined) {
								adaptationDirectBoss.boss_type_id = catDirectBossType.id;
							}
						}

						if (directTutor != undefined) {
							adaptationDirectTutor = docAdaptation.TopElem.tutors.ObtainChildByKey(directTutor.person_id);
							tools.common_filling('collaborator', adaptationDirectTutor, directTutor.person_id);
							if (catTutorBossType != undefined) {
								adaptationDirectTutor.boss_type_id = catTutorBossType.id;
							}
						}
					}
				} catch (e) {
					log(e.message + " 05.02.2024 #42423 Назначение наставников 1С")
				}

				try {
					if (ArrayOptFind(aTutors, "This == 5") != undefined) {
						oSuperviserBoss = getSuperviser(docCollaborator.TopElem.position_parent_id);

						if (oSuperviserBoss != undefined) {
							curUserID = oSuperviserBoss;
							inSuperviserGroup = tools.is_by_group_id(iGroupSuperviserID);

							if (tools_web.is_true(inSuperviserGroup)) {
								adaptationSuperviserBoss = docAdaptation.TopElem.tutors.ObtainChildByKey(oSuperviserBoss);
								tools.common_filling('collaborator', adaptationSuperviserBoss, oSuperviserBoss);
								if (catSuperviserBossType != undefined) {
									adaptationSuperviserBoss.boss_type_id = catSuperviserBossType.id;
								}
							}
						}
					}
				} catch (e) {
					log(e.message + "Назначение супервайзера наставника")
				}

				docAdaptation.Save();

				iCountCreated++;
        resultObj.countCreateAdapt = iCountCreated;
				iAdaptationID = docAdaptation.DocID;

        arrBossSendNotification = new Array();
        for (_send_type in aSendTypes) {
          switch (String(_send_type)) {
            // уведомление сотруднику
            case "1":
              if (iPersonNotificationID != undefined)
                try {
                  if (docCollaborator.TopElem.email.Value == undefined || docCollaborator.TopElem.email.Value == "") {
                    if (iBossNomailNotificationID != undefined) {
                      oDirectBoss = tools.get_uni_user_boss(docCollaborator.TopElem)
                      tools.create_notification(
                        iBossNomailNotificationID,
                        oDirectBoss.id.Value,
                        "",
                        iAdaptationID
                      );
                    }
                  } else {
                    tools.create_notification(iPersonNotificationID, _col.id, "", iAdaptationID, docCollaborator.TopElem, docAdaptation.TopElem);
                  }
                }
              catch (err) {
                log(err)
              }
              break;
            // уведомление руководителю
            case "2":
              if (iTutorNotificationID != undefined) {
                try {
                  oDirectBoss = tools.get_uni_user_boss(docCollaborator.TopElem)
                  if (oDirectBoss != undefined) {
                    arrBossSendNotification.push(oDirectBoss.id.Value)
                  } else if (iAdminNobossNotificationID != undefined) {
                    arrAdmins = tools.open_doc(iGroupAdminsID).TopElem.collaborators
                    for (oAdmin in arrAdmins) {
                      tools.create_notification(
                        iAdminNobossNotificationID,
                        oAdmin.collaborator_id.Value,
                        "",
                        iAdaptationID
                      );
                    }
                  }
                } catch (e) {
                  log(e.message)
                }
              }
              break;
            // уведомление наставнику
            case "3":
              try {
                oDirectBoss = tools.get_uni_user_boss(docCollaborator.TopElem);
                for (oTutor in docAdaptation.TopElem.tutors) {
                  teTutor = tools.open_doc(oTutor.person_id).TopElem;
                  if (teTutor.email.Value != undefined && teTutor.email.Value != "") {
                    if(oTutor.boss_type_id == OptInt("5703809445382982252")) {
                      tools.create_notification(
                        iTutorAppointmentNotificationID,
                        teTutor.id.Value,
                        "",
                        iAdaptationID
                      );
                    }
                  } else {
                    tools.create_notification(
                      iBossTutorNomailNotificationID,
                      oDirectBoss.id.Value,
                      oTutor.person_fullname,
                      iAdaptationID
                    );
                  }
                }
              } catch (e) {
                log(e.message)
              }
              break;
          }
        }
        for (_boss_id in ArraySelectDistinct(arrBossSendNotification, "This")) {
          try {
            tools.create_notification(iTutorNotificationID, _boss_id, "", _col.id, null, docAdaptation.TopElem);
          } catch (err) {
            log(err)
          }
        }

        // назначение администраторов адаптации
        try {
          arrAdminGroup = getPersonFromGroup(iGroupAdminsID)
          for(admin in arrAdminGroup) {
            adaptationAdmins = docAdaptation.TopElem.tutors.ObtainChildByKey(admin.id)
            tools.common_filling('collaborator', adaptationAdmins, admin.id)
            if(catAdministratorBossType != undefined) {
              adaptationAdmins.boss_type_id = catAdministratorBossType.id
            }
          }

        } catch (error) {
          log(error.message + "Назначение администраторов адаптации")
        }

				// Временное отключение автоназначения
				arrDisabledAutoAppointmentTasks = []
				try {
					sTypicalDevelopmementProgramId = ArrayOptFirstElem(arrTempObjectRequirements).GetOptProperty("requirement_object_id").Value
					docTypicalDevelopmementProgram = tools.open_doc(OptInt(sTypicalDevelopmementProgramId))
					for (oTypicalTask in docTypicalDevelopmementProgram.TopElem.tasks) {
						if (oTypicalTask.auto_appoint_learning.Value) {
							oTypicalTask.auto_appoint_learning = false
							arrDisabledAutoAppointmentTasks.push(oTypicalTask.id.Value)
						}
					}
					docTypicalDevelopmementProgram.Save()
				} catch (e) {
					log(e.message + " 05.02.2024 Временное отключение автоназначения")
				}

				tools.call_code_library_method("libTalentPool", "AssignTypicalPrograms", [iAdaptationID, docAdaptation, ArrayExtract(arrTempObjectRequirements, "This.requirement_object_id")]);

				// Установка статуса в работе и назначение курсов и тестов
				try {
					docAdaptation = tools.open_doc(docAdaptation.TopElem.id)
					dAdaptationCreationDate = Date(docAdaptation.TopElem.doc_info.creation.date)
					dAdaptationCreationDate = Date(Day(dAdaptationCreationDate) + '.' + Month(dAdaptationCreationDate) + '.' + Year(dAdaptationCreationDate) + ' 00:00')
					docAdaptation.TopElem.status = 'active'
					for (oTask in docAdaptation.TopElem.tasks) {
						try {
							dTaskStartDate = Date(oTask.start_date)
							oTaskStartDate = Date(Day(dTaskStartDate) + '.' + Month(dTaskStartDate) + '.' + Year(dTaskStartDate) + ' 00:00')
							if (dAdaptationCreationDate >= oTaskStartDate) {
								oTask.status = 'active'
							}
							if (
								oTask.status.Value == 'active' &&
								ArrayOptFind(arrDisabledAutoAppointmentTasks, "This == " + XQueryLiteral(oTask.typical_development_program_task_id)) != undefined
							) {
								if (oTask.type.Value == 'learning') {
									response = tools.activate_course_to_person(
										docAdaptation.TopElem.person_id.Value,
										oTask.object_id.Value
									)
									oTask.active_learning_id = response.TopElem.id

								} else if (oTask.type.Value == 'test_learning') {
									response = tools.activate_test_to_person(
										docAdaptation.TopElem.person_id.Value,
										oTask.object_id.Value
									)
									activeTestLearning = ArrayOptFirstElem(XQuery(
										"for $elem in active_test_learnings where $elem/person_id = " + docAdaptation.TopElem.person_id.Value +
										" and $elem/assessment_id = " + oTask.object_id.Value +
										" return $elem"
									))
									oTask.active_test_learning_id = activeTestLearning.id
								}
							}
						} catch (e) {
							log("Установка статуса в работе и назначение курсов и тестов: " + e.message)
						}
					}

					docAdaptation.Save()
				} catch (e) {
					log("Назначение статуса в работе: " + e.message)
				}

				// Восстановление автоназначения
				try {
					sTypicalDevelopmementProgramId = ArrayOptFirstElem(arrTempObjectRequirements).GetOptProperty("requirement_object_id").Value
					docTypicalDevelopmementProgram = tools.open_doc(OptInt(sTypicalDevelopmementProgramId))
					for (oTypicalTask in docTypicalDevelopmementProgram.TopElem.tasks) {
						if (ArrayOptFind(arrDisabledAutoAppointmentTasks, "This == " + XQueryLiteral(oTypicalTask.id))) {
							oTypicalTask.auto_appoint_learning = true
						}
					}
					docTypicalDevelopmementProgram.Save()
				} catch (e) {
					log(e.message + "Восстановление автоназначения")
				}

				// Прикрепление профилей КПЭ к плану адаптации
				try {
          docAdaptation = tools.open_doc(docAdaptation.TopElem.id)
          teAdaptation = docAdaptation.TopElem
          xCollaborator = ArrayOptFirstElem(
            XQuery("for $elem in collaborators where $elem/id = " + teAdaptation.person_id + " return $elem")
          )
          if (!xCollaborator.hire_date.Value || !xCollaborator.position_date.Value) {
            log('У сотрудника ' + xCollaborator.id + ' нет даты приема!')
          }
          isCollaboratorNew = ((DateToRawSeconds(teAdaptation.start_date.Value) - DateToRawSeconds(xCollaborator.hire_date.Value)) / 86400) <= int_hire_date_days
          isCollaboratorTransfered = ((DateToRawSeconds(teAdaptation.start_date.Value) - DateToRawSeconds(xCollaborator.position_date.Value)) / 86400) <= int_position_date_days
          isCollaboratorSales = ArrayOptFind(
            tools.open_doc(INT_GROUP_SALES).TopElem.collaborators,
            "This.collaborator_id == " + xCollaborator.id.Value
          ) != undefined
          isCollaboratorNotSales = ArrayOptFind(
            tools.open_doc(INT_GROUP_NOT_SALES).TopElem.collaborators,
            "This.collaborator_id == " + xCollaborator.id.Value
          ) != undefined
          isCollaboratorLogist = ArrayOptFind(
            tools.open_doc(INT_GROUP_LOGIST).TopElem.collaborators,
            "This.collaborator_id == " + xCollaborator.id.Value
          ) != undefined
          isCollaboratorLogistCud = ArrayOptFind(
            tools.open_doc(INT_GROUP_LOGIST_CUD).TopElem.collaborators,
            "This.collaborator_id == " + xCollaborator.id.Value
          ) != undefined

          oKpiSearchParams = {
            'Новый сотрудник': false,
            'Переведенный сотрудник': false,
            'Продающий': false,
            'Непродающий': false,
            'Логист': false,
            'ЛогистЦУД': false
          }

          if (isCollaboratorNew) {
            oKpiSearchParams['Новый сотрудник'] = true
          } else if (isCollaboratorTransfered) {
            oKpiSearchParams['Переведенный сотрудник'] = true
          }

          if (isCollaboratorSales) {
            oKpiSearchParams['Продающий'] = true
          } else if (isCollaboratorNotSales) {
            oKpiSearchParams['Непродающий'] = true
          } else if (isCollaboratorLogist) {
            oKpiSearchParams['Логист'] = true
          } else if (isCollaboratorLogistCud) {
            oKpiSearchParams['ЛогистЦУД'] = true
          }

          xarrKpiProfiles = XQuery("for $elem in kpi_profiles return $elem")
          for (xKpiProfile in xarrKpiProfiles) {

            docKpiProfile = tools.open_doc(xKpiProfile.id)
            if (docKpiProfile != undefined) {
              isKpiFit = true
              for (xKnowledgePart in docKpiProfile.TopElem.knowledge_parts) {

                if (
                  oKpiSearchParams.GetOptProperty(xKnowledgePart.knowledge_part_name.Value) != undefined &&
                  !oKpiSearchParams.GetOptProperty(xKnowledgePart.knowledge_part_name.Value)
                ) {
                  isKpiFit = false
                }
              }

              if (isKpiFit) {
                oPeriod = ArrayOptFind(docKpiProfile.TopElem.knowledge_parts, "StrContains(This.knowledge_part_name, 'месяц', true)")
                if (oPeriod != undefined) {
                  sPeriod = oPeriod.knowledge_part_name.Value.split(' ')[0]
                  if (sPeriod == "1") {
                    /* oKpiProfileInAdaptaion = teAdaptation.custom_elems.ObtainChildByKey('kpi_profile_30')
                    oKpiProfileInAdaptaion.value = xKpiProfile.id.Value */

                  } else if (sPeriod == "2" || sPeriod == "3") {
                    oKpiProfileInAdaptaion = teAdaptation.custom_elems.ObtainChildByKey('kpi_profile_60_90')
                    oKpiProfileInAdaptaion.value = xKpiProfile.id.Value
                  }
                }
              }
            }
          }
          docAdaptation.Save()
        } catch (e) {
          log(e.message + " #42447 Прикрепление профилей КПЭ к плану адаптации")
        }

				if (!docAdaptation.TopElem.plan_readiness_date.HasValue) {
					catMaxEndDateTask = ArrayOptMax(ArraySelect(docAdaptation.TopElem.tasks, "This.plan_date.HasValue"), "plan_date");
					if (catMaxEndDateTask != undefined) {
						docAdaptation.TopElem.plan_readiness_date = catMaxEndDateTask.plan_date;
						docAdaptation.Save()
					}
				}
			} else {
				iAdaptationID = catAdaptation.id;
				docAdaptation = tools.open_doc(iAdaptationID);
				if (docAdaptation == undefined) {
					log("Не удалось открыть карточку адаптации " + iAdaptationID);
					continue;
				}
				arrTempObjectRequirements = ArraySelect(arrTempObjectRequirements, "!docAdaptation.TopElem.tasks.ChildByKeyExists( This.requirement_object_id, 'typical_development_program_id' )");
				if (ArrayOptFirstElem(arrTempObjectRequirements) == undefined) {
					continue;
				}
			}
		} catch (ex) {
			log("Автоматическое назначение адаптаций " + ex);
		}
	}
	log("Создано адаптаций " + iCountCreated)

  return resultObj
}

function dataReducer(body, userId) {
  var selectedAction = body.GetOptProperty('selectedAction');
  var action = ObjectType(selectedAction) === 'JsObject' ? selectedAction.GetOptProperty('value', '') : '';

  switch (action) {
    case 'getCourses':
    case 'getAssessments':
      requireSectionAccess(userId, 1);
      return assignTraining(body, action === 'getAssessments');
    case 'getGroups':
      requireSectionAccess(userId, 2);
      return addToGroup(body);
    default:
      throw HttpError({ code: 400, message: 'Выберите действие из списка.' });
  }
}

function handler(body, method, userId) {
  if (method === 'checkUserRole') {
    return checkUserRole(userId);
  }
  if (method === 'dataReducer') {
    return dataReducer(body, userId);
  }

  var sectionId = CONFIG.METHOD_SECTIONS.GetOptProperty(method, 0);
  if (!sectionId) {
    throw HttpError({ code: 400, message: 'Неизвестный метод запроса.' });
  }
  requireSectionAccess(userId, sectionId);

  switch (method) {
    case 'getCourses': return getCourses();
    case 'getAssessments': return getAssessments();
    case 'getGroups': return getGroups();
    case 'getCollaborators': return getCollaborators(body);
    case 'addToGroup': return addToGroup(body);
    case 'deletePersonFromGroup': return deletePersonFromGroup(body);
    case 'moveToGroup': return moveToGroup(body);
    case 'installLeader': return installLeader(body);
    case 'getPersonsGroup': return getPersonsGroup(body);
    case 'rewardsUpdate': return rewardsUpdate(body);
    case 'mentorsProfileUpdate': return mentorsProfileUpdate(body);
    case 'checkMentorsData': return checkMentorsData(body);
    case 'assignAdaptation': return assignAdaptation(body);
    case 'uploadingQuestions': return uploadingQuestions(body);
    case 'getRecentQuestions': return getRecentQuestions(body);
    case 'createAssessment': return createAssessment(body);
  }
}

function main(req, res) {
  if (req.Method === 'OPTIONS') {
    req.SetRespStatus(204, '');
    return;
  }

  var method = req.Query.GetOptProperty('method', '');
  var body = {};
  var userId;

  try {
    userId = OptInt(req.Session.Env.curUserID, 0);
    if (userId === 0) {
      throw HttpError({ code: 401, message: 'Войдите в систему, чтобы продолжить.' });
    }

    if (!IsEmptyValue(req.Body)) {
      try {
        body = ParseJson(req.Body);
      } catch (parseError) {
        throw HttpError({ code: 400, message: 'Не удалось прочитать данные запроса.' });
      }
      if (ObjectType(body) !== 'JsObject') {
        throw HttpError({ code: 400, message: 'Некорректный формат данных запроса.' });
      }
    }

    res.Write(tools.object_to_text(handler(body, method, userId), 'json'));
  } catch (error) {
    if (responseError == undefined) {
      log('Метод ' + method + ': ' + error, 'ERROR');
      responseError = { code: 500, message: 'Внутренняя ошибка сервера.' };
    }
    req.SetRespStatus(responseError.code, '');
    res.Write(tools.object_to_text({
      success: false,
      code: responseError.code,
      message: responseError.message
    }, 'json'));
  }
}

main(Request, Response);
%>
