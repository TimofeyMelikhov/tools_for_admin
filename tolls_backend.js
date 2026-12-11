<%
/**
 * Серверный API инструментов администратора.
 * Проверяет доступ к разделам, выполняет операции и возвращает результаты в JSON.
 * Технические подробности ошибок сохраняются в журнале tools_log.
 */

// ============================================================================
// #region Настройки API и общие функции
// ============================================================================
Request.RespContentType = "application/json";
Request.AddRespHeader("Content-Security-Policy", "frame-ancestors 'self'");
Request.AddRespHeader("X-XSS-Protection", "1");
Request.AddRespHeader("X-Frame-Options", "SAMEORIGIN");

var CONFIG = {
  ASSESSMENT_CATEGORY_ID: '7196223977071540682',
  MAX_SCORE_CUSTOM_FIELD_CODE: 'max_score',
  LOG_NAME: 'tools_log',
  PERSON_LOOKUP_BATCH_SIZE: 500,
  GROUP_LEADER_BOSS_TYPE_ID: '6148914691236517290',
  ADAPTATION: {
    RECENT_DAYS: 20,
    SUPERVISOR_SUBDIVISION_TYPE_ID: '7105332651422086498',
    TUTOR_NOTICE_TYPE_ID: '5703809445382982252',
    NOTIFICATIONS: {
      EMPLOYEE: '7146169092266397766',
      DIRECT_BOSS: '7146169629248269491',
      EMPLOYEE_WITHOUT_EMAIL: '6992442901426592165',
      EMPLOYEE_WITHOUT_BOSS: '6993074572807339018',
      TUTOR: '6993074572807339059',
      TUTOR_WITHOUT_EMAIL: '6993074572807339106'
    }
  },
  QUESTION_HISTORY_DAYS: 5,
  RELEASES: {
    RELEASE_ROOT: 'x-local://wt/data/project_release_console',
    WEB_ROOT: 'x-local://wt/web',
    LIB_ROOT: 'x-local://wtv/libs',
    MAX_ARCHIVE_BASE64_CHARS: 34952536,
    MAX_FILES: 5000,
    MAX_TREE_DEPTH: 16,
    MAX_EXTRACTED_BYTES: 209715200,
    PROJECT_CODE_CHARS: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-',
    LIBRARY_CODE_CHARS: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_',
    RELEASE_RECORD_TYPE_CODE: 'project_release_record',
    MAX_REGISTRY_ROWS: 100,
    MAX_STORED_ARTIFACTS_PER_TARGET: 2,
    LOG_NAME: 'project_release_console'
  },
  // Пункты меню и параметры карточки шаблона, в которых заданы группы доступа.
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
    },
    {
      id: 5,
      title: 'Управление системой',
      route: '/systemManagement',
      image: '',
      accessParam: 'systemManagementGroup'
    }
  ],
  // Какой раздел должен быть доступен для вызова каждого метода.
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
    checkMentorsData: 4,
    list_release_targets: 5,
    list_releases: 5,
    release_project: 5,
    release_library: 5,
    rollback_release: 5
  }
};

var responseError;

/** Читает настройку из параметров карточки серверного шаблона. */
function getParam(name) {
  return tools_web.get_web_param(curParams, name, undefined, 0);
}

/** Выполняет SQL-запрос и загружает все строки результата. */
function selectAll(query) {
  return ArraySelectAll(tools.xquery('sql: ' + query));
}

/** Формирует Unicode-литерал для SQL-запроса, сохраняя значение NULL. */
function sqlText(value) {
  if (value === null || value === undefined) {
    return 'CAST(NULL AS nvarchar(4000))';
  }

  return 'N' + SqlLiteral('' + value);
}

/** Сохраняет код и сообщение HTTP-ошибки для обработчика запроса и прерывает операцию. */
function HttpError(errorObject) {
  responseError = errorObject;
  throw new Error(errorObject.message);
}

/** Пишет сообщение с уровнем и ID шаблона в журнал инструментов администратора. */
function log(message, type) {
  type = IsEmptyValue(type) ? 'INFO' : StrUpperCase(type);
  if (ObjectType(message) === 'JsObject' || ObjectType(message) === 'JsArray') {
    message = tools.object_to_text(message, 'json');
  }
  EnableLog(CONFIG.LOG_NAME, true);
  LogEvent(CONFIG.LOG_NAME, '[' + type + '][tools][' + customWebTemplate.id + ']: ' + message);
  EnableLog(CONFIG.LOG_NAME, false);
}

// #endregion
// ============================================================================

// ============================================================================
// #region Доступ к разделам
// ============================================================================
/** По членству в настроенных группах определяет, какие разделы меню доступны пользователю. */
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

/** Возвращает ошибку 403, если у пользователя нет доступа к разделу. */
function requireSectionAccess(userId, sectionId) {
  if (ArrayOptFindByKey(checkUserRole(userId), sectionId, 'id') == undefined) {
    throw HttpError({ code: 403, message: 'У вас нет доступа к этому разделу.' });
  }
}

// #endregion
// ============================================================================

// ============================================================================
// #region Excel — чтение строк и поиск сотрудников
// ============================================================================
/** Читает массив строк Excel и отклоняет запрос, если передано значение другого типа. */
function getExcelRows(body) {
  var rows = body.GetOptProperty('excelObj', []);
  if (ObjectType(rows) !== 'JsArray') {
    throw HttpError({ code: 400, message: 'Передайте данные в виде списка строк.' });
  }
  return rows;
}

// Сравнение кириллицы и пробелов остаётся на стороне БД.
/**
 * Сопоставляет строки Excel с сотрудниками пакетами, сохраняя порядок строк. Отмечает отсутствие
 * совпадений, неоднозначный поиск и пакеты для повторной загрузки.
 */
function findRightPersons(rows, result, operation, mode) {
  var persons = [];
  var retryRanges = [];
  var excelRanges = [];
  var retryCount = 0;
  var errors = [];
  var fields = 'c.id, c.fullname, c.position_name, c.position_parent_name';
  var fullnameKey = 'fullname';
  var positionKey = 'position_name';
  var matchConditions = "
      AND (input.position_name IS NULL OR c.position_name = input.position_name)
      AND (input.position_parent_name IS NULL OR c.position_parent_name = input.position_parent_name)
    WHERE c.is_dismiss = 0
       OR (c.is_dismiss = 1 AND c.dismiss_date >= DATEADD(month, -3, CAST(GETDATE() AS date)))
  ";
  var batchEnd;
  var values;
  var candidatesByRow;
  var row;
  var candidates;
  var candidate;
  var matches;
  var rowIndex;
  var excelRowNumber;
  var excelRange;

  if (mode === 'adaptation') {
    fields += ', c.position_id, c.position_parent_id';
  } else if (mode === 'mentorCheck') {
    // Сверка использует точную пару ФИО и должности без фильтра по дате увольнения.
    fullnameKey = 'mentor';
    positionKey = 'mentor_position_name';
    fields += ",
      LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"mentor_award_chick\"])[1]/value',
        'varchar(100)'), 10) AS mentor_award_chick,
      LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"mentor_award_owl\"])[1]/value',
        'varchar(100)'), 10) AS mentor_award_owl,
      LEFT(cc.data.value('(collaborator/custom_elems/custom_elem[name=\"selection_procedure\"])[1]/value',
        'varchar(100)'), 10) AS selection_procedure
    ";
    matchConditions = "
        AND c.position_name = input.position_name
      LEFT JOIN collaborator cc ON c.id = cc.id
    ";
  }

  for (var batchStart = 0; batchStart < rows.length; batchStart += CONFIG.PERSON_LOOKUP_BATCH_SIZE) {
    batchEnd = batchStart + CONFIG.PERSON_LOOKUP_BATCH_SIZE;
    if (batchEnd > rows.length) {
      batchEnd = rows.length;
    }
    values = [];
    candidatesByRow = [];
    for (rowIndex = batchStart; rowIndex < batchEnd; rowIndex++) {
      row = rows[rowIndex];
      if (ObjectType(row) !== 'JsObject') {
        throw HttpError({ code: 400, message: 'Некорректные данные сотрудника. Запись ' + (rowIndex + 1) + '.' });
      }
      excelRowNumber = OptInt(row.GetOptProperty('excelRowNumber'), rowIndex + 2);
      if (excelRowNumber < 2) {
        excelRowNumber = rowIndex + 2;
      }
      row.SetProperty('excelRowNumber', excelRowNumber);
      values.push('(' + rowIndex + ', ' + sqlText(row.GetOptProperty(fullnameKey, null)) + ', '
        + sqlText(row.GetOptProperty(positionKey, null)) + ', '
        + sqlText(row.GetOptProperty('position_parent_name', null)) + ')');
      candidatesByRow.push([]);
    }

    try {
      candidates = selectAll("
        SELECT input.row_index, " + fields + "
        FROM (VALUES " + values.join(',') + ") AS input(row_index, fullname, position_name, position_parent_name)
        INNER JOIN collaborators c
          ON c.fullname = input.fullname
      " + matchConditions);

      for (candidate in candidates) {
        rowIndex = OptInt(candidate.row_index);
        candidatesByRow[rowIndex - batchStart].push(candidate);
      }
    } catch (error) {
      retryRanges.push({ firstRow: batchStart + 1, lastRow: batchEnd });
      retryCount += batchEnd - batchStart;
      errors.push('Строки данных ' + (batchStart + 1) + '–' + batchEnd + ': ' + error);
      excelRange = undefined;
      for (rowIndex = batchStart; rowIndex < batchEnd; rowIndex++) {
        excelRowNumber = rows[rowIndex].excelRowNumber;
        if (excelRange === undefined || excelRowNumber !== excelRange.lastRow + 1) {
          excelRange = { firstRow: excelRowNumber, lastRow: excelRowNumber };
          excelRanges.push(excelRange);
        } else {
          excelRange.lastRow = excelRowNumber;
        }
        persons.push(null);
      }
      continue;
    }

    for (rowIndex = batchStart; rowIndex < batchEnd; rowIndex++) {
      matches = candidatesByRow[rowIndex - batchStart];
      if (matches.length === 0) {
        result.notFoundPersons.push(rows[rowIndex]);
        persons.push(null);
      } else if (matches.length > 1) {
        for (candidate in matches) {
          result.dublicatePersons.push({
            excelRowNumber: rows[rowIndex].excelRowNumber,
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
  }

  if (errors.length > 0) {
    result.SetProperty('retry', {
      processedRows: rows.length - retryCount,
      totalRows: rows.length,
      ranges: retryRanges,
      excelRanges: excelRanges
    });
    log('Поиск сотрудников. ' + operation + '. Обработано ' + (rows.length - retryCount)
      + ' из ' + rows.length + ' строк. ' + errors.join('\n'), 'ERROR');
  }

  return persons;
}

// #endregion
// ============================================================================

// ============================================================================
// #region Управление обучением — списки для назначения
// ============================================================================
/** Возвращает курсы из категории, настроенной для назначения обучения. */
function getCourses() {
  var categoryCourseId = getParam("categoryCourseId")
  return selectAll("SELECT c.id, c.name, c.code, c.modification_date FROM courses c CROSS APPLY c.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryCourseId));
}
/** Возвращает тесты из категории, настроенной для назначения обучения. */
function getAssessments() {
  var categoryAssessmentsId = getParam("categoryAssessmentsId")
  return selectAll("SELECT id, code, title AS name, modification_date FROM assessments a CROSS APPLY a.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryAssessmentsId));
}
// #endregion
// ============================================================================

// ============================================================================
// #region Управление группами — список, поиск и состав
// ============================================================================
/** Возвращает группы из категории, заданной в настройках раздела. */
function getGroups() {
  var categoryGroupId = getParam("categoryGroupId")
  return selectAll("SELECT g.id, g.code, g.name, g.modification_date FROM groups g CROSS APPLY g.role_id.nodes('/role_id') AS R(x) WHERE R.x.value('.', 'varchar(50)') = " + SqlLiteral('' + categoryGroupId));
}
/** Ищет действующих сотрудников по части ФИО от двух символов. */
function getCollaborators(body) {
  var search = Trim('' + body.GetOptProperty('search', ''));
  if (StrCharCount(search) < 2) {
    return [];
  }

  return selectAll("
    SELECT c.id, c.fullname, c.position_name, c.position_parent_name
    FROM collaborators c
    WHERE c.is_dismiss = 0 AND c.fullname LIKE " + sqlText('%' + search + '%') + "
    ORDER BY c.fullname, c.id
  ");
}

/** Возвращает список уникальных сотрудников выбранной группы. */
function getPersonsGroup(body) {
  var groupId = OptInt(body.GetOptProperty('id'), 0);
  if (!groupId) {
    throw HttpError({ code: 400, message: 'Выберите группу.' });
  }

  return selectAll("
    SELECT DISTINCT c.id, c.fullname, c.position_name, c.position_parent_name
    FROM group_collaborators gc
    INNER JOIN collaborators c ON c.id = gc.collaborator_id
    WHERE gc.group_id = " + groupId + "
    ORDER BY c.fullname, c.id
  ");
}

// #endregion
// ============================================================================

// ============================================================================
// #region Управление обучением — назначение, вопросы и тесты
// ============================================================================
/**
 * Назначает выбранный курс или тест сотрудникам из Excel. Отдельно учитывает новые, прежние и
 * неподтверждённые назначения.
 */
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

  var operation = isTest ? 'Назначение теста ' : 'Назначение курса ';
  var persons = findRightPersons(excelData, result, operation + objectId);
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
        message: 'Не удалось назначить обучение для строки Excel ' + excelData[index].excelRowNumber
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

// ----------------------------------------------------------------------------
// #region Импорт и поиск вопросов
// ----------------------------------------------------------------------------
/**
 * Собирает изображения текущих ответов по их позициям для восстановления после обновления
 * вопроса.
 */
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

/** Определяет, должен ли пользователь ввести текстовый или числовой ответ. */
function isInputQuestionType(questionType) {
  return questionType == 'gap_fill' || questionType == 'numerical_fill_in_blank';
}

/** Разбирает варианты ответа, разделённые знаком #, убирая лишние пробелы и пустые значения. */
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

/** Добавляет ответ и условие сравнения текста или числа, если задано ожидаемое значение. */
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

/** Читает пары соответствий из JSON и возвращает пустой список при ошибке формата. */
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

/** Сохраняет левую и правую части пары в ответе на вопрос о соответствии. */
function addMatchItemAnswer(questionTopElem, matchPair) {
  var answerChild = questionTopElem.answers.AddChild();
  var valueChild = answerChild.values.AddChild();

  answerChild.text = matchPair.left;
  valueChild.text = matchPair.right;
}

/**
 * Создаёт или обновляет вопросы по коду из Excel. При ошибке сообщает строку и число сохранённых
 * вопросов.
 */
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

/** Проверяет формат даты фильтра вопросов и подставляет дату по умолчанию для пустого поля. */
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

/** Возвращает вопросы, созданные в заданном диапазоне дат включительно, от новых к старым. */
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

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Создание и публикация тестов
// ----------------------------------------------------------------------------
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

// #endregion
// ----------------------------------------------------------------------------
// #endregion
// ============================================================================

// ============================================================================
// #region Управление группами — изменение состава и назначение руководителя
// ============================================================================
/** Извлекает ID выбранной группы или сотрудника и возвращает 400 при некорректном значении. */
function requireGroupRecordId(record, message) {
  var id = ObjectType(record) === 'JsObject' ? OptInt(record.GetOptProperty('id'), 0) : 0;
  if (id === 0) {
    throw HttpError({ code: 400, message: message });
  }
  return id;
}

/** Проверяет ID группы и запрещает менять группу доступа к управлению системой из этого раздела. */
function requireEditableGroupId(record, message) {
  var id = requireGroupRecordId(record, message);
  if (id === OptInt(getParam('systemManagementGroup'), 0)) {
    throw HttpError({ code: 403, message: 'Эта группа управляет доступом к разделу «Управление системой».' });
  }
  return id;
}

/**
 * Открывает карточку по ID и проверяет её тип. Используется в группах и адаптации.
 */
function openTypedDoc(id, catalog, message) {
  var doc = tools.open_doc(id);
  if (doc == undefined || doc.TopElem.Name != catalog) {
    throw HttpError({ code: 404, message: message });
  }
  return doc;
}

/** Готовит данные сотрудника для результата групповой операции, сохраняя номер строки Excel. */
function groupPerson(id, fullname, excelRowNumber) {
  var name = IsEmptyValue(fullname) ? '' + id : '' + fullname;
  return {
    id: id,
    fullname: name,
    excelRowNumber: excelRowNumber
  };
}

/** Проверяет список выбранных сотрудников и исключает повторяющиеся ID. */
function getSelectedGroupPeople(body) {
  var selected = body.GetOptProperty('selectedUsers', []);
  if (ObjectType(selected) !== 'JsArray' || selected.length === 0) {
    throw HttpError({ code: 400, message: 'Выберите сотрудников.' });
  }

  var persons = [];
  var seen = {};
  var person;
  var id;
  var key;

  for (person in selected) {
    id = requireGroupRecordId(person, 'В списке выбранных сотрудников есть запись без идентификатора.');
    key = 'person_' + id;
    if (!seen.HasProperty(key)) {
      seen.SetProperty(key, true);
      persons.push(groupPerson(id, person.GetOptProperty('fullname')));
    }
  }

  return persons;
}

/** Инициализирует счётчики и списки результатов операции с группой. */
function newGroupResult() {
  return {
    success: true,
    code: 200,
    message: '',
    counterPersons: 0,
    refreshMembers: false,
    notProcessed: [],
    personIssues: [],
    unchangedPersons: [],
    notFoundPersons: [],
    dublicatePersons: []
  };
}

/** Записывает сотрудника, строку Excel и причину в список результатов операции. */
function addGroupPersonOutcome(outcomes, person, reason) {
  outcomes.push({
    id: '' + person.id,
    fullname: person.fullname,
    excelRowNumber: person.excelRowNumber,
    reason: reason
  });
}

/** Отмечает, что сотрудник не обработан, и сохраняет причину для интерфейса. */
function addGroupPersonIssue(result, person, reason) {
  result.notProcessed.push(person.fullname);
  addGroupPersonOutcome(result.personIssues, person, reason);
}

/**
 * Формирует итоговое сообщение, статус и счётчик с учётом пропусков и строк для повторной
 * загрузки.
 */
function finishGroupResult(result, actionText, successCode) {
  if (result.code === 500) {
    return result;
  }

  var retry = result.GetOptProperty('retry');
  result.success = result.personIssues.length === 0 && result.notFoundPersons.length === 0
    && result.dublicatePersons.length === 0 && retry === undefined;
  result.code = result.success ? successCode : 101;
  result.message = actionText + ' — ' + result.counterPersons + '.';

  if (result.unchangedPersons.length > 0) {
    result.message += ' Без изменений — ' + result.unchangedPersons.length + '.';
  }
  if (!result.success) {
    result.message += ' Подробности по остальным сотрудникам указаны ниже.';
  }
  return result;
}

/** Отмечает сбой сохранения группы для затронутых сотрудников и пишет исключение в журнал. */
function groupWriteFailed(result, persons, operation, reason, error) {
  result.success = false;
  result.code = 500;
  result.message = reason;
  var person;

  for (person in persons) {
    addGroupPersonIssue(result, person, reason);
  }

  log(operation + ': ' + error, 'ERROR');
  return result;
}

/**
 * Добавляет в группу выбранного сотрудника или найденных по Excel сотрудников. Отдельно отмечает
 * повторы и прежнее членство.
 */
function addToGroup(body) {
  var groupId = requireEditableGroupId(body.GetOptProperty('currentGroup'), 'Выберите группу.');
  var excelData = getExcelRows(body);
  var result = newGroupResult();
  var people = [];
  var person;
  var matches;
  var match;
  var selectedId;
  var selectedPerson;

  if (excelData.length > 0) {
    matches = findRightPersons(excelData, result, 'Добавление в группу ' + groupId);
    for (var index = 0; index < matches.length; index++) {
      match = matches[index];
      if (match !== null) {
        people.push(groupPerson(OptInt(match.id), match.fullname, excelData[index].excelRowNumber));
      }
    }
  } else {
    selectedId = requireGroupRecordId(body.GetOptProperty('selectedUser'), 'Выберите сотрудника или загрузите Excel.');
    selectedPerson = openTypedDoc(selectedId, 'collaborator', 'Сотрудник не найден.');
    people.push(groupPerson(selectedId, selectedPerson.TopElem.fullname));
  }

  if (people.length === 0) {
    return finishGroupResult(result, 'Добавлено сотрудников', 201);
  }

  var groupDoc = openTypedDoc(groupId, 'group', 'Группа не найдена.');
  var members = groupDoc.TopElem.collaborators;
  var added = [];
  var seen = {};
  var key;

  for (person in people) {
    key = 'person_' + person.id;
    if (members.GetOptChildByKey(person.id) != undefined) {
      addGroupPersonOutcome(result.unchangedPersons, person, 'Уже в группе');
    } else if (seen.HasProperty(key)) {
      addGroupPersonOutcome(result.unchangedPersons, person, 'Сотрудник повторяется в файле');
    } else {
      seen.SetProperty(key, true);
      added.push(person);
    }
  }

  try {
    for (person in added) {
      members.ObtainChildByKey(person.id);
    }
    if (added.length > 0) {
      result.refreshMembers = true;
      groupDoc.Save();
      result.counterPersons = added.length;
    }
  } catch (error) {
    return groupWriteFailed(result, added, 'Добавление в группу ' + groupId,
      'Не удалось подтвердить добавление сотрудников в группу.', error);
  }
  return finishGroupResult(result, 'Добавлено сотрудников', 201);
}

/** Удаляет выбранных сотрудников из карточки группы и считает сохранённые изменения. */
function deletePersonFromGroup(body) {
  var groupId = requireEditableGroupId(body.GetOptProperty('currentGroup'), 'Выберите группу.');
  var people = getSelectedGroupPeople(body);
  var groupDoc = openTypedDoc(groupId, 'group', 'Группа не найдена.');
  var members = groupDoc.TopElem.collaborators;
  var result = newGroupResult();
  var removed = [];
  var person;

  for (person in people) {
    if (members.GetOptChildByKey(person.id) == undefined) {
      addGroupPersonOutcome(result.unchangedPersons, person, 'В карточке группы нет отдельной записи сотрудника');
    } else {
      removed.push(person);
    }
  }

  try {
    for (person in removed) {
      members.DeleteOptChildByKey(person.id);
    }
    if (removed.length > 0) {
      result.refreshMembers = true;
      groupDoc.Save();
      result.counterPersons = removed.length;
    }
  } catch (error) {
    return groupWriteFailed(result, removed, 'Удаление из группы ' + groupId,
      'Не удалось подтвердить удаление сотрудников из группы.', error);
  }

  return finishGroupResult(result, 'Удалено сотрудников', 200);
}

/** Подтверждает членство в целевой группе перед удалением записей из исходной. */
function moveToGroup(body) {
  var sourceId = requireEditableGroupId(body.GetOptProperty('currentGroup'), 'Выберите исходную группу.');
  var targetId = requireEditableGroupId(body.GetOptProperty('targetGroup'), 'Выберите целевую группу.');
  if (sourceId == targetId) {
    throw HttpError({ code: 400, message: 'Выберите разные исходную и целевую группы.' });
  }

  var people = getSelectedGroupPeople(body);
  var source = openTypedDoc(sourceId, 'group', 'Исходная группа не найдена.');
  var target = openTypedDoc(targetId, 'group', 'Целевая группа не найдена.');
  var sourceMembers = source.TopElem.collaborators;
  var targetMembers = target.TopElem.collaborators;
  var result = newGroupResult();
  var toMove = [];
  var toAdd = [];
  var missingTargetMember;
  var sourceModified = false;
  var remaining = [];
  var person;
  var operation = 'Перемещение из группы ' + sourceId + ' в группу ' + targetId;

  for (person in people) {
    missingTargetMember = targetMembers.GetOptChildByKey(person.id) == undefined;
    if (sourceMembers.GetOptChildByKey(person.id) == undefined) {
      if (missingTargetMember) {
        addGroupPersonIssue(result, person, 'В исходной группе нет отдельной записи сотрудника');
      } else {
        addGroupPersonOutcome(result.unchangedPersons, person, 'Уже в целевой группе');
      }
      continue;
    }

    if (missingTargetMember) {
      toAdd.push(person);
    }
    toMove.push(person);
  }

  try {
    for (person in toAdd) {
      targetMembers.ObtainChildByKey(person.id);
    }
    if (toAdd.length > 0) {
      result.refreshMembers = true;
      target.Save();
    }
    if (toMove.length > 0) {
      target = openTypedDoc(targetId, 'group', 'Целевая группа не найдена.');
      targetMembers = target.TopElem.collaborators;
      for (person in toMove) {
        if (targetMembers.GetOptChildByKey(person.id) == undefined) {
          throw new Error('В сохранённой целевой группе отсутствует сотрудник ' + person.id);
        }
      }
    }
  } catch (error) {
    return groupWriteFailed(result, toMove, operation,
      'Перемещение остановлено при сохранении целевой группы.', error);
  }

  if (toMove.length > 0) {
    try {
      // Перечитываем исходную карточку после сохранения целевой группы.
      source = openTypedDoc(sourceId, 'group', 'Исходная группа не найдена.');
      sourceMembers = source.TopElem.collaborators;
      for (person in toMove) {
        if (sourceMembers.GetOptChildByKey(person.id) != undefined) {
          sourceMembers.DeleteOptChildByKey(person.id);
          sourceModified = true;
        }
      }
      if (sourceModified) {
        result.refreshMembers = true;
        source.Save();
        source = openTypedDoc(sourceId, 'group', 'Исходная группа не найдена.');
        sourceMembers = source.TopElem.collaborators;
      }
      for (person in toMove) {
        if (sourceMembers.GetOptChildByKey(person.id) == undefined) {
          result.counterPersons++;
        } else {
          remaining.push(person.id);
          addGroupPersonIssue(result, person,
            'Сотрудник есть в целевой группе. Удаление из исходной группы не подтверждено.');
        }
      }
    } catch (error) {
      return groupWriteFailed(result, toMove, operation,
        'Сотрудники есть в целевой группе. Не удалось подтвердить удаление из исходной группы. Перемещение можно повторить.', error);
    }
  }

  if (remaining.length > 0) {
    log(operation + '. После сохранения в исходной группе остались сотрудники ' + remaining.join(', '), 'ERROR');
  }

  return finishGroupResult(result, 'Перемещено сотрудников', 200);
}

/** Назначает выбранного сотрудника функциональным руководителем участников группы. */
function installLeader(body) {
  var groupId = requireEditableGroupId(body.GetOptProperty('currentGroup'), 'Выберите группу.');
  var leaderId = requireGroupRecordId(body.GetOptProperty('selectedUser'), 'Выберите руководителя группы.');
  var bossTypeId = OptInt(CONFIG.GROUP_LEADER_BOSS_TYPE_ID);
  var groupDoc = openTypedDoc(groupId, 'group', 'Группа не найдена.');
  var leaderDoc = openTypedDoc(leaderId, 'collaborator', 'Руководитель не найден.');
  var leader = leaderDoc.TopElem;
  var result = newGroupResult();
  var errors = [];
  var member;
  var person;
  var personDoc;
  var managers;
  var manager;

  for (member in groupDoc.TopElem.collaborators) {
    person = groupPerson(OptInt(member.collaborator_id), member.person_fullname);
    try {
      personDoc = openTypedDoc(person.id, 'collaborator', 'Сотрудник не найден.');
      person.fullname = '' + personDoc.TopElem.fullname;
      managers = personDoc.TopElem.func_managers;
      managers.DeleteChildren('This.boss_type_id == ' + bossTypeId);
      manager = managers.ObtainChildByKey(leaderId);
      tools.common_filling('collaborator', manager, leaderId, leader);
      manager.boss_type_id = bossTypeId;
      personDoc.Save();
      result.counterPersons++;
    } catch (error) {
      errors.push('Сотрудник ' + person.id + ': ' + error);
      addGroupPersonIssue(result, person, 'Не удалось подтвердить назначение руководителя');
    }
  }

  if (errors.length > 0) {
    log('Назначение руководителя ' + leaderId + ' для группы ' + groupId + '. ' + errors.join('\n'), 'ERROR');
  }
  if (result.counterPersons === 0 && errors.length === 0) {
    result.message = 'В группе нет сотрудников, которым можно назначить руководителя.';
    return result;
  }
  return finishGroupResult(result, 'Назначен руководитель для сотрудников', 200);
}

// #endregion
// ============================================================================

// ============================================================================
// #region Управление наставниками
// ============================================================================
/** Проверяет, что для операции с наставниками переданы строки Excel. */
function getMentorExcelRows(body) {
  var rows = getExcelRows(body);
  if (rows.length === 0) {
    throw HttpError({ code: 400, message: 'Добавьте строки Excel для обработки.' });
  }
  return rows;
}

/** Готовит счётчики и списки результатов операции с наставниками. */
function newMentorResult(totalRows) {
  return {
    totalRows: totalRows,
    counterPersons: 0,
    notFoundPersons: [],
    dublicatePersons: [],
    unchangedPersons: [],
    failedPersons: []
  };
}

/** Сохраняет номер исходной строки, данные сотрудника и причину результата. */
function mentorRowOutcome(row, person, reason) {
  return {
    excelRowNumber: row.excelRowNumber,
    fullname: RValue(person.fullname),
    position_name: RValue(person.position_name),
    position_parent_name: RValue(person.position_parent_name),
    reason: reason
  };
}

/** Сохраняет карточку сотрудника, если хотя бы одно значение действительно изменилось. */
function saveMentorFields(personId, changes) {
  var doc = openTypedDoc(OptInt(personId), 'collaborator', 'Карточка сотрудника не найдена.');
  var customFields = doc.TopElem.custom_elems;
  var changed = false;
  var change;
  var previousField;
  var previousValue;
  var previousText;
  var nextText;

  for (change in changes) {
    previousField = customFields.GetOptChildByKey(change.code);
    previousValue = previousField == undefined ? null : RValue(previousField.value);
    previousText = previousValue === null || previousValue === undefined ? '' : '' + previousValue;
    nextText = change.value === null || change.value === undefined ? '' : '' + change.value;
    if (previousText !== nextText) {
      customFields.ObtainChildByKey(change.code).value = change.value;
      changed = true;
    }
  }

  if (changed) {
    doc.Save();
  }
  return changed;
}

/**
 * Применяет строки в порядке файла и продолжает работу с другими сотрудниками при сбое записи.
 * После сбоя следующие строки того же сотрудника ждут повторной загрузки в исходном порядке.
 */
function updateMentorFields(body, fields, operation) {
  var rows = getMentorExcelRows(body);
  var result = newMentorResult(rows.length);
  var persons = findRightPersons(rows, result, operation);
  var blocked = {};
  var errors = [];
  var row;
  var person;
  var changes;
  var field;
  var value;
  var invalid;
  var key;
  var blockedRow;

  for (var index = 0; index < rows.length; index++) {
    person = persons[index];
    if (person === null) {
      continue;
    }
    row = rows[index];
    changes = [];
    invalid = false;
    for (field in fields) {
      if (!field.skipEmpty && !row.HasProperty(field.input)) {
        invalid = true;
        break;
      }
      value = row.GetOptProperty(field.input, null);
      if (!field.skipEmpty || !IsEmptyValue(value)) {
        changes.push({ code: field.code, value: value });
      }
    }

    if (invalid) {
      result.failedPersons.push(mentorRowOutcome(row, person, 'В строке отсутствует поле «Процедура отбора».'));
      continue;
    }
    if (changes.length === 0) {
      result.unchangedPersons.push(mentorRowOutcome(row, person, 'В строке нет значений наград для обновления.'));
      continue;
    }

    key = 'person_' + person.id;
    blockedRow = blocked.GetOptProperty(key);
    if (blockedRow !== undefined) {
      result.failedPersons.push(mentorRowOutcome(row, person, 'Сбой обновления этого сотрудника в строке '
        + blockedRow + '. Загрузите его проблемные строки повторно в исходном порядке.'));
      continue;
    }

    try {
      if (saveMentorFields(person.id, changes)) {
        result.counterPersons++;
      } else {
        result.unchangedPersons.push(mentorRowOutcome(row, person, 'В карточке уже указаны эти значения.'));
      }
    } catch (error) {
      blocked.SetProperty(key, row.excelRowNumber);
      result.failedPersons.push(mentorRowOutcome(row, person, 'Не удалось подтвердить сохранение. Загрузите строку повторно.'));
      errors.push('Строка Excel ' + row.excelRowNumber + ', сотрудник ' + person.id + ': ' + error);
    }
  }

  if (errors.length > 0) {
    log(operation + '. ' + errors.join('\n'), 'ERROR');
  }
  return result;
}

/** Записывает заполненные в Excel значения наград в карточки найденных наставников. */
function rewardsUpdate(body) {
  return updateMentorFields(body, [
    { input: 'chick', code: 'mentor_award_chick', skipEmpty: true },
    { input: 'owl', code: 'mentor_award_owl', skipEmpty: true }
  ], 'Обновление наград наставников');
}

/** Записывает значение процедуры отбора, включая явную очистку поля пустой ячейкой. */
function mentorsProfileUpdate(body) {
  return updateMentorFields(body, [
    { input: 'mentor', code: 'selection_procedure', skipEmpty: false }
  ], 'Обновление профиля наставника');
}

/** Возвращает данные наставника по точному совпадению ФИО и должности для каждой строки Excel. */
function checkMentorsData(body) {
  var rows = getMentorExcelRows(body);
  var result = newMentorResult(rows.length);
  result.SetProperty('rows', []);
  var persons = findRightPersons(rows, result, 'Проверка данных наставников', 'mentorCheck');
  var person;

  for (var index = 0; index < rows.length; index++) {
    person = persons[index];
    if (person === null) {
      continue;
    }
    result.rows.push({
      rowIndex: index,
      excelRowNumber: rows[index].excelRowNumber,
      fullname: RValue(person.fullname),
      position_name: RValue(person.position_name),
      mentor_award_chick: RValue(person.mentor_award_chick),
      mentor_award_owl: RValue(person.mentor_award_owl),
      selection_procedure: RValue(person.selection_procedure)
    });
  }

  result.counterPersons = result.rows.length;
  result.SetProperty('success', result.GetOptProperty('retry') === undefined);
  result.SetProperty('code', 200);
  result.SetProperty('message', 'Проверка выполнена');
  return result;
}

// #endregion
// ============================================================================

// ============================================================================
// #region Назначение адаптации
// ============================================================================
// ----------------------------------------------------------------------------
// #region Проверки и подбор программ
// ----------------------------------------------------------------------------
/** Проверяет дату начала адаптации и отклоняет неверный формат или будущую дату. */
function getAdaptationStartDate(body) {
  var value = body.GetOptProperty('startDate', '');
  if (IsEmptyValue(value)) {
    throw HttpError({ code: 400, message: 'Укажите дату начала адаптации.' });
  }
  var date = OptDate(value);
  if (date == undefined || StrXmlDate(date, false) != value) {
    throw HttpError({ code: 400, message: 'Укажите дату начала адаптации.' });
  }
  if (date > DateNewTime(Date(), 0, 0, 0)) {
    throw HttpError({ code: 400, message: 'Дата начала адаптации не может быть позже сегодняшнего дня.' });
  }
  return date;
}

/** Загружает указанные поля каталога для набора ID и пропускает запрос при пустом наборе. */
function adaptationCatalogByIds(catalog, field, ids, fields, filter) {
  if (ArrayOptFirstElem(ids) == undefined) {
    return [];
  }
  return ArraySelectAll(tools.xquery("for $e in " + catalog + "
    where MatchSome($e/" + field + ", (" + ArrayMerge(ids, 'This', ',') + "))" + filter + "
    return $e/Fields(" + fields + ")"
  ));
}

/** Разбирает список ID семейств, разделённый точкой с запятой. */
function getAdaptationFamilyIds(value) {
  var raw = '' + value;
  return ArraySelect(ArrayExtract(raw.split(';'), 'OptInt(This)'), 'This != undefined');
}

/**
 * Загружает правила подбора типовых программ и существующие карточки адаптации для пакета
 * сотрудников.
 */
function getAdaptationRules(persons) {
  var positionIds = ArrayExtractKeys(ArraySelect(persons, 'This.position_id.HasValue'), 'position_id');
  var positions = adaptationCatalogByIds('positions', 'id', ArraySelectDistinct(positionIds),
    "'id','position_common_id','position_family_id'", '');
  var commonIds = ArrayExtractKeys(ArraySelect(positions, 'This.position_common_id.HasValue'), 'position_common_id');
  var positionCommons = adaptationCatalogByIds('position_commons', 'id', ArraySelectDistinct(commonIds),
    "'id','position_familys'", '');
  var familyIds = ArrayExtractKeys(ArraySelect(positions, 'This.position_family_id.HasValue'), 'position_family_id');
  var positionCommon;
  for (positionCommon in ArraySelect(positionCommons, 'This.position_familys.HasValue')) {
    familyIds = ArrayUnion(familyIds, getAdaptationFamilyIds(positionCommon.position_familys));
  }

  var subdivisionIds = ArrayExtractKeys(ArraySelect(persons, 'This.position_parent_id.HasValue'), 'position_parent_id');
  var subdivisionGroups = adaptationCatalogByIds('subdivision_group_subdivisions', 'subdivision_id',
    ArraySelectDistinct(subdivisionIds), "'subdivision_id','subdivision_group_id'", '');
  var groupIds = ArrayExtractKeys(subdivisionGroups, 'subdivision_group_id');
  var requirementIds = ArrayUnion(ArrayExtractKeys(positionCommons, 'id'), familyIds);
  requirementIds = ArraySelectDistinct(ArrayUnion(requirementIds, groupIds));
  var requirements = adaptationCatalogByIds('object_requirements', 'object_id', requirementIds,
    "'object_id','additional_param','requirement_object_id'", " and $e/requirement_object_type = 'typical_development_program'");
  var personIds = ArraySelectDistinct(ArrayExtractKeys(persons, 'id'));
  var existing = adaptationCatalogByIds('career_reserves', 'person_id', personIds,
    "'id','person_id','status','start_date'", " and $e/position_type = 'adaptation'");

  return {
    positions: positions,
    positionCommons: positionCommons,
    subdivisionGroups: subdivisionGroups,
    requirements: requirements,
    existing: existing
  };
}

/**
 * Подбирает уникальные программы по типовой должности, семействам и группам подразделений с
 * правилами ext или any.
 */
function getAdaptationProgramIds(person, rules) {
  var requirementIds = [];
  var position;
  var positionCommon;
  if (person.position_id.HasValue) {
    position = ArrayOptFindByKey(rules.positions, person.position_id, 'id');
  }

  if (position != undefined && position.position_common_id.HasValue) {
    positionCommon = ArrayOptFindByKey(rules.positionCommons, position.position_common_id, 'id');
    if (positionCommon != undefined) {
      requirementIds.push(positionCommon.id.Value);
    }
    if (position.position_family_id.HasValue) {
      requirementIds.push(position.position_family_id);
    }
    if (positionCommon != undefined && positionCommon.position_familys.HasValue) {
      requirementIds = ArrayUnion(requirementIds, getAdaptationFamilyIds(positionCommon.position_familys));
    }
  }

  if (person.position_parent_id.HasValue) {
    requirementIds = ArrayUnion(requirementIds, ArrayExtractKeys(
      ArraySelectByKey(rules.subdivisionGroups, person.position_parent_id, 'subdivision_id'), 'subdivision_group_id'));
  }
  if (ArrayOptFirstElem(requirementIds) == undefined) {
    return [];
  }

  var requirements = ArrayIntersect(rules.requirements, requirementIds, 'This.object_id', 'This');
  requirements = ArraySelect(requirements, "This.additional_param == 'ext' || This.additional_param == 'any'");
  return ArrayExtractKeys(ArraySelectDistinct(requirements, 'This.requirement_object_id'), 'requirement_object_id');
}

/** Находит действующую карточку или карточку с недавней либо будущей датой начала. */
function getExistingAdaptation(personId, rules, today) {
  var existing = ArraySelectByKey(rules.existing, personId, 'person_id');
  var active;
  var entry;
  for (entry in existing) {
    if (entry.start_date.HasValue && (entry.start_date.Value > today
        || (DateToRawSeconds(today) - DateToRawSeconds(entry.start_date.Value)) / 86400 <= CONFIG.ADAPTATION.RECENT_DAYS)) {
      return entry;
    }
    if (entry.status.Value == 'active') {
      active = entry;
    }
  }
  return active;
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Руководитель, наставники и администраторы
// ----------------------------------------------------------------------------
/** Находит ID типа руководителя или наставника по коду из справочника. */
function getAdaptationBossTypeId(types, code) {
  var type = ArrayOptFindByKey(types, code, 'code');
  return type == undefined ? 0 : OptInt(type.id, 0);
}

/**
 * Ищет супервайзера среди руководителей подразделения сотрудника и родительских подразделений.
 */
function getAdaptationSupervisor(subdivisionId) {
  if (subdivisionId === 0) {
    return 0;
  }
  var managers = tools.xquery("sql:
    WITH RecursiveCTE AS (
      SELECT id, parent_object_id FROM subdivisions WHERE id = " + subdivisionId + "
      UNION ALL
      SELECT s.id, s.parent_object_id FROM subdivisions s
      INNER JOIN RecursiveCTE rcte ON s.id = rcte.parent_object_id
    )
    SELECT m.value('(./person_id)[1]', 'varchar(max)') person_id,
      m.value('(./boss_type_id)[1]', 'varchar(max)') boss_type_id
    FROM RecursiveCTE rcte
    JOIN subdivision s ON s.id = rcte.id
    OUTER APPLY s.data.nodes('subdivision/func_managers/func_manager') AS managers(m);
  ");
  var supervisorTypeId = OptInt(CONFIG.ADAPTATION.SUPERVISOR_SUBDIVISION_TYPE_ID, 0);
  var manager;
  for (manager in managers) {
    if (OptInt(manager.boss_type_id, 0) == supervisorTypeId) {
      return OptInt(manager.person_id, 0);
    }
  }
  return 0;
}

/** Проверяет членство найденного супервайзера в настроенной группе. */
function isAdaptationSupervisorAllowed(supervisorId, groupId) {
  var group = openTypedDoc(groupId, 'group', 'Группа супервайзеров наставников не найдена.');
  return group.TopElem.collaborators.ChildByKeyExists(supervisorId);
}

/**
 * Добавляет причину в результат строки и готовит запись с техническими подробностями для журнала.
 */
function addAdaptationIssue(outcome, errors, message, error) {
  if (ArrayOptFind(outcome.issues, 'This == ' + CodeLiteral(message)) == undefined) {
    outcome.issues.push(message);
  }
  errors.push('Строка Excel ' + outcome.excelRowNumber + ', сотрудник ' + outcome.personId
    + ', адаптация ' + outcome.adaptationId + '. ' + message + ' ' + error);
}

/** Добавляет ответственного в карточку адаптации и заполняет данные сотрудника и тип роли. */
function addAdaptationTutor(plan, tutorId, bossTypeId) {
  var tutor = plan.tutors.ObtainChildByKey(tutorId);
  tools.common_filling('collaborator', tutor, tutorId);
  if (bossTypeId !== 0) {
    tutor.boss_type_id = bossTypeId;
  }
}

/** Добавляет в карточку руководителя, наставника и допущенного супервайзера. */
function fillAdaptationTutors(plan, collaborator, runtime, outcome, errors) {
  var directBossId = 0;
  var boss;
  try {
    boss = tools.get_uni_user_boss(collaborator);
    if (boss != undefined) {
      directBossId = OptInt(boss.id, 0);
    }
    if (directBossId !== 0) {
      addAdaptationTutor(plan, directBossId, runtime.directBossTypeId);
    }
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось назначить непосредственного руководителя.', error);
  }

  try {
    if (runtime.tutorTypeId !== 0) {
      var tutor = ArrayOptFindByKey(collaborator.func_managers, runtime.tutorTypeId, 'boss_type_id');
      if (tutor != undefined) {
        addAdaptationTutor(plan, OptInt(tutor.person_id), runtime.tutorTypeId);
      }
    }
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось назначить наставника.', error);
  }

  try {
    var supervisorId = getAdaptationSupervisor(OptInt(collaborator.position_parent_id, 0));
    if (supervisorId !== 0 && isAdaptationSupervisorAllowed(supervisorId, runtime.supervisorGroupId)) {
      addAdaptationTutor(plan, supervisorId, runtime.supervisorTypeId);
    }
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось назначить супервайзера наставника.', error);
  }
  return directBossId;
}

/** Сохраняет состав ответственных для уведомлений до добавления администраторов адаптации. */
function getAdaptationNotificationTutors(tutors) {
  var recipients = [];
  var tutor;
  for (tutor in tutors) {
    recipients.push({
      id: OptInt(tutor.person_id, 0),
      bossTypeId: OptInt(tutor.boss_type_id, 0),
      fullname: '' + tutor.person_fullname
    });
  }
  return recipients;
}

/**
 * Загружает состав группы администраторов один раз за запрос и добавляет её участников в план.
 */
function fillAdaptationAdmins(plan, runtime) {
  if (!runtime.HasProperty('admins')) {
    if (runtime.adminGroupId === 0) {
      throw new Error('В параметрах шаблона не задана группа администраторов адаптации.');
    }
    runtime.SetProperty('admins', selectAll("
      SELECT DISTINCT c.id
      FROM group_collaborators gc
      INNER JOIN collaborators c ON c.id = gc.collaborator_id
      WHERE gc.group_id = " + runtime.adminGroupId
    ));
  }
  var admin;
  for (admin in runtime.admins) {
    addAdaptationTutor(plan, OptInt(admin.id), runtime.adminTypeId);
  }
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Формирование плана, обучение и уведомления
// ----------------------------------------------------------------------------
/** Возвращает автоназначение задачам первой программы, для которых его временно отключили. */
function restoreAdaptationAutoAppointment(programId, taskIds) {
  var doc = tools.open_doc(programId);
  var task;
  var changed = false;
  for (task in doc.TopElem.tasks) {
    if (ArrayOptFind(taskIds, 'This == ' + CodeLiteral(RValue(task.id))) != undefined
        && task.auto_appoint_learning.Value != true) {
      task.auto_appoint_learning = true;
      changed = true;
    }
  }
  if (changed) {
    doc.Save();
  }
}

/**
 * Применяет типовые программы штатной библиотекой и после вызова пытается восстановить флаги
 * автоназначения первой программы.
 */
function assignAdaptationProgramTasks(doc, programIds, firstProgramId, outcome, errors) {
  var program = tools.open_doc(firstProgramId);
  var disabledTaskIds = [];
  var task;
  var result;
  var assignmentFailed = false;
  var assignmentError;

  // Штатная библиотека читает флаги из карточки первой программы.
  try {
    for (task in program.TopElem.tasks) {
      if (task.auto_appoint_learning.Value == true) {
        disabledTaskIds.push(RValue(task.id));
        task.auto_appoint_learning = false;
      }
    }
    if (disabledTaskIds.length > 0) {
      program.Save();
    }

    result = tools.call_code_library_method('libTalentPool', 'AssignTypicalPrograms', [doc.DocID, doc, programIds]);
    if (result == undefined) {
      throw new Error('AssignTypicalPrograms не вернул результат.');
    }
    if (OptInt(result.error, 1) !== 0) {
      throw new Error('AssignTypicalPrograms: ' + result.errorText);
    }
  } catch (error) {
    assignmentFailed = true;
    assignmentError = error;
  }
  if (disabledTaskIds.length > 0) {
    try {
      restoreAdaptationAutoAppointment(firstProgramId, disabledTaskIds);
    } catch (error) {
      addAdaptationIssue(outcome, errors, 'Не удалось восстановить автоназначение в типовой программе.',
        'Типовая программа ' + firstProgramId + ': ' + error);
    }
  }

  if (assignmentFailed) {
    throw assignmentError;
  }
  return disabledTaskIds;
}

/** Извлекает ID назначения из числа или карточки, возвращённых WebSoft. */
function getAdaptationLearningId(assignment) {
  if (assignment === null || assignment === undefined) {
    throw new Error('Платформа не подтвердила назначение обучения.');
  }
  var id = OptInt(assignment);
  if (id === undefined) {
    id = OptInt(assignment.DocID, 0);
  }
  if (id === 0) {
    throw new Error('Платформа не вернула идентификатор назначения обучения.');
  }
  return id;
}

/**
 * Переводит задачи с наступившей датой в работу, назначает нужные курсы и тесты первой программы
 * и сохраняет план.
 */
function activateAdaptationTasks(doc, collaborator, firstProgramId, disabledTaskIds, outcome, errors) {
  var plan = doc.TopElem;
  var creationDay = DateNewTime(Date(plan.doc_info.creation.date), 0, 0, 0);
  var personId = OptInt(plan.person_id);
  var task;
  var objectId;
  var assignment;
  var assessment;
  plan.status = 'active';

  for (task in plan.tasks) {
    if (!task.start_date.HasValue) {
      continue;
    }
    try {
      if (creationDay >= DateNewTime(Date(task.start_date), 0, 0, 0)) {
        task.status = 'active';
      }
      if (task.status.Value != 'active' || OptInt(task.typical_development_program_id, 0) != firstProgramId
          || ArrayOptFind(disabledTaskIds, 'This == ' + CodeLiteral(RValue(task.typical_development_program_task_id))) == undefined) {
        continue;
      }

      objectId = OptInt(task.object_id, 0);
      if (task.type.Value == 'learning') {
        assignment = tools.activate_course_to_person(personId, objectId, null, collaborator);
        task.active_learning_id = getAdaptationLearningId(assignment);
      } else if (task.type.Value == 'test_learning') {
        assessment = openTypedDoc(objectId, 'assessment', 'Тест не найден.');
        assignment = tools.activate_test_to_person(personId, objectId, null, collaborator, assessment.TopElem);
        task.active_test_learning_id = getAdaptationLearningId(assignment);
      }
    } catch (error) {
      addAdaptationIssue(outcome, errors, 'Не удалось выполнить автоматическое назначение или изменить статус задачи.',
        'Задача ' + task.id + ': ' + error);
    }
  }

  if (!plan.plan_readiness_date.HasValue) {
    var latest = ArrayOptMax(ArraySelect(plan.tasks, 'This.plan_date.HasValue'), 'plan_date');
    if (latest != undefined) {
      plan.plan_readiness_date = latest.plan_date;
    }
  }
  doc.Save();
}

/**
 * Формирует уведомления о назначении сотруднику, руководителю и наставникам. При отсутствии
 * руководителя уведомляет администраторов.
 */
function sendAdaptationNotifications(doc, collaborator, directBossId, tutors, runtime, outcome, errors) {
  var planId = doc.DocID;
  var personId = OptInt(doc.TopElem.person_id);
  var notifications = CONFIG.ADAPTATION.NOTIFICATIONS;

  try {
    if (!IsEmptyValue(RValue(collaborator.email))) {
      tools.create_notification(OptInt(notifications.EMPLOYEE), personId, '', planId, collaborator, doc.TopElem);
    } else if (directBossId !== 0) {
      tools.create_notification(OptInt(notifications.EMPLOYEE_WITHOUT_EMAIL), directBossId, '', planId);
    }
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось отправить уведомление о назначении сотруднику.', error);
  }

  try {
    if (directBossId !== 0) {
      tools.create_notification(OptInt(notifications.DIRECT_BOSS), directBossId, '', personId, null, doc.TopElem);
    } else {
      var admins = openTypedDoc(runtime.adminGroupId, 'group', 'Группа администраторов адаптации не найдена.');
      var admin;
      for (admin in admins.TopElem.collaborators) {
        try {
          tools.create_notification(OptInt(notifications.EMPLOYEE_WITHOUT_BOSS), OptInt(admin.collaborator_id), '', planId);
        } catch (error) {
          addAdaptationIssue(outcome, errors, 'Не удалось уведомить администратора об отсутствии руководителя.', error);
        }
      }
    }
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось отправить уведомление руководителю или администраторам.', error);
  }

  var tutor;
  var tutorDoc;
  for (tutor in tutors) {
    try {
      tutorDoc = openTypedDoc(tutor.id, 'collaborator', 'Наставник не найден.');
      if (!IsEmptyValue(RValue(tutorDoc.TopElem.email))) {
        if (tutor.bossTypeId == OptInt(CONFIG.ADAPTATION.TUTOR_NOTICE_TYPE_ID)) {
          tools.create_notification(OptInt(notifications.TUTOR), tutor.id, '', planId);
        }
      } else if (directBossId !== 0) {
        tools.create_notification(OptInt(notifications.TUTOR_WITHOUT_EMAIL), directBossId, tutor.fullname, planId);
      }
    } catch (error) {
      addAdaptationIssue(outcome, errors, 'Не удалось отправить уведомление о назначении наставника.',
        'Наставник ' + tutor.id + ': ' + error);
    }
  }
}

/**
 * Сохраняет карточку сотрудника, подтверждает формирование задач и запускает обучение и
 * уведомления. Отмечает частичный результат при сбое после сохранения.
 */
function createAdaptationPlan(person, collaborator, startDate, programIds, runtime, result, outcome, errors) {
  var doc = OpenNewDoc('x-local://wtv/wtv_career_reserve.xmd');
  doc.BindToDb();
  var plan = doc.TopElem;
  plan.person_id = person.id;
  plan.status = 'active';
  tools.common_filling('collaborator', plan, person.id, collaborator);
  plan.start_date = startDate;
  plan.readiness_percent = 0;
  plan.position_type = 'adaptation';
  plan.position_name = collaborator.position_name;
  plan.subdivision_id = collaborator.position_parent_id;
  plan.autocalculate_readiness_percent = false;

  var directBossId = fillAdaptationTutors(plan, collaborator, runtime, outcome, errors);
  var notificationTutors = getAdaptationNotificationTutors(plan.tutors);

  try {
    fillAdaptationAdmins(plan, runtime);
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось назначить администраторов адаптации.', error);
  }

  doc.Save();
  outcome.adaptationId = '' + doc.DocID;
  outcome.status = 'partial';
  result.countCreateAdapt++;

  var firstProgramId = OptInt(ArrayFirstElem(programIds));
  var disabledTaskIds = assignAdaptationProgramTasks(doc, programIds, firstProgramId, outcome, errors);
  var savedPlan = openTypedDoc(doc.DocID, 'career_reserve', 'Карточка адаптации не найдена.');
  if (ArrayOptFirstElem(savedPlan.TopElem.tasks) == undefined) {
    throw new Error('После применения типовых программ в карточке нет задач.');
  }

  try {
    activateAdaptationTasks(savedPlan, collaborator, firstProgramId, disabledTaskIds, outcome, errors);
  } catch (error) {
    addAdaptationIssue(outcome, errors, 'Не удалось сохранить статусы, назначения обучения или срок готовности.', error);
  }

  sendAdaptationNotifications(savedPlan, collaborator, directBossId, notificationTutors, runtime, outcome, errors);
  if (outcome.issues.length === 0) {
    outcome.status = 'assigned';
  }
}

// #endregion
// ----------------------------------------------------------------------------

/**
 * Проверяет условия назначения адаптации и собирает результаты по исходным строкам Excel.
 */
function assignAdaptation(body) {
  var startDate = getAdaptationStartDate(body);
  var excelData = getExcelRows(body);
  if (excelData.length === 0) {
    throw HttpError({ code: 400, message: 'Добавьте строки с сотрудниками.' });
  }
  var result = {
    startDate: StrXmlDate(startDate, false),
    countCreateAdapt: 0,
    notFoundPersons: [],
    dublicatePersons: [],
    notFoundProgramm: [],
    haveAProgramm: [],
    haventPosDate: [],
    outcomes: []
  };
  var persons = findRightPersons(excelData, result, 'Назначение адаптации', 'adaptation');
  var person;
  var hasMatches = false;
  for (person in persons) {
    if (person !== null) {
      hasMatches = true;
      break;
    }
  }
  if (!hasMatches) {
    return result;
  }

  var types = ArraySelectAll(tools.xquery("for $e in boss_types
    where MatchSome($e/code, ('main','talent_pool_tutor','superviser_tutor','talent_pool_administrator'))
    return $e/Fields('id','code')"
  ));
  var runtime = {
    directBossTypeId: getAdaptationBossTypeId(types, 'main'),
    tutorTypeId: getAdaptationBossTypeId(types, 'talent_pool_tutor'),
    supervisorTypeId: getAdaptationBossTypeId(types, 'superviser_tutor'),
    adminTypeId: getAdaptationBossTypeId(types, 'talent_pool_administrator'),
    supervisorGroupId: OptInt(getParam('group_superviser'), 0),
    adminGroupId: OptInt(getParam('admin_adaptation_group'), 0)
  };
  var today = Date();
  var seen = {};
  var errors = [];
  var batchEnd = 0;
  var batchPersons;
  var rules;
  var rulesError;
  var batchIndex;
  var outcome;
  var key;
  var collaborator;
  var programIds;
  var existing;
  var missingDates;
  var message;

  for (var index = 0; index < persons.length; index++) {
    person = persons[index];
    if (person === null) {
      continue;
    }
    outcome = {
      personId: '' + person.id,
      fullname: '' + person.fullname,
      excelRowNumber: excelData[index].excelRowNumber,
      adaptationId: '',
      status: 'failed',
      reason: '',
      issues: []
    };
    result.outcomes.push(outcome);
    if (index >= batchEnd) {
      batchEnd = index + CONFIG.PERSON_LOOKUP_BATCH_SIZE;
      if (batchEnd > persons.length) {
        batchEnd = persons.length;
      }
      batchPersons = [];
      for (batchIndex = index; batchIndex < batchEnd; batchIndex++) {
        if (persons[batchIndex] !== null) {
          batchPersons.push(persons[batchIndex]);
        }
      }
      rules = undefined;
      try {
        rules = getAdaptationRules(batchPersons);
      } catch (error) {
        rulesError = error;
      }
    }
    if (rules === undefined) {
      addAdaptationIssue(outcome, errors, 'Не удалось проверить типовые программы и действующую адаптацию. Повторите загрузку этой строки.', rulesError);
      continue;
    }

    key = 'person_' + person.id;
    if (seen.HasProperty(key)) {
      outcome.status = 'skipped';
      outcome.reason = 'Сотрудник повторяется в файле.';
      continue;
    }
    seen.SetProperty(key, true);

    try {
      existing = getExistingAdaptation(person.id, rules, today);
      if (existing != undefined) {
        outcome.status = 'skipped';
        outcome.adaptationId = '' + existing.id;
        outcome.reason = 'У сотрудника уже есть карточка действующей или недавней адаптации.';
        result.haveAProgramm.push(outcome.fullname);
        continue;
      }

      collaborator = openTypedDoc(OptInt(person.id), 'collaborator', 'Карточка сотрудника не найдена.').TopElem;
      missingDates = [];
      if (IsEmptyValue(RValue(collaborator.hire_date))) {
        missingDates.push('дата найма');
      }
      if (IsEmptyValue(RValue(collaborator.position_date))) {
        missingDates.push('дата вступления в должность');
      }
      if (missingDates.length > 0) {
        outcome.status = 'skipped';
        outcome.reason = 'В карточке сотрудника не заполнены поля «' + missingDates.join('» и «') + '».';
        result.haventPosDate.push(outcome.fullname);
        continue;
      }

      programIds = getAdaptationProgramIds(person, rules);
      if (ArrayOptFirstElem(programIds) == undefined) {
        outcome.status = 'skipped';
        outcome.reason = 'Для нового назначения не найдена подходящая типовая программа адаптации.';
        result.notFoundProgramm.push(outcome.fullname);
        continue;
      }

      createAdaptationPlan(person, collaborator, startDate, programIds, runtime, result, outcome, errors);
    } catch (error) {
      message = outcome.status === 'partial'
        ? 'Карточка создана. Не удалось подтвердить формирование плана адаптации.'
        : 'Не удалось подтвердить создание карточки адаптации.';
      addAdaptationIssue(outcome, errors, message, error);
    }
  }

  if (errors.length > 0) {
    log('Назначение адаптации. ' + errors.join('\n'), 'ERROR');
  }
  return result;
}

// #endregion
// ============================================================================

// ============================================================================
// #region Управление системой — консоль релизов
// ============================================================================
// ----------------------------------------------------------------------------
// #region Пути, артефакты и регистрация библиотек
// ----------------------------------------------------------------------------
/** Преобразует значение в строку, подставляя пустую строку для отсутствующих значений. */
function getString(value) {
  if (value == undefined || value == null) {
    return '';
  }
  return '' + value;
}

/** Читает поле записи релиза с учётом формата сохранённых данных. */
function getRecordValue(record, fieldName, defaultValue) {
  var value;

  if (record == undefined || record == null) {
    return defaultValue;
  }
  try {
    return record.GetOptProperty(fieldName, defaultValue);
  } catch (error) {
  }
  try {
    value = record[fieldName];
    if (value != undefined && value != null) {
      return value;
    }
  } catch (error) {
  }
  return defaultValue;
}

/** Читает запись релиза, сохранённую как JSON. */
function readStoredRecord(value) {
  var source = getString(value);

  if (source == '') {
    throw 'Пустые данные записи реестра.';
  }
  return tools.read_object(source);
}

/** Проверяет код проекта или библиотеки по набору допустимых символов. */
function isSafeCode(value, allowedChars) {
  var code = getString(value);
  var codeLength = StrCharCount(code);
  var position;
  var symbol;

  if (codeLength < 1 || codeLength > 64) {
    return false;
  }

  for (position = 0; position < codeLength; position++) {
    symbol = StrCharRangePos(code, position, position + 1);
    if (StrContains(allowedChars, symbol) == false) {
      return false;
    }
  }

  return true;
}

/** Проверяет имя файла или папки без составляющих пути. */
function isSafeLeafName(value) {
  var name = getString(value);

  if (name == '' || name == '.' || name == '..') {
    return false;
  }

  return StrContains(name, '/') == false &&
    StrContains(name, '\\') == false &&
    StrContains(name, ':') == false &&
    StrContains(name, '..') == false;
}

/** Формирует идентификатор выпуска внутри реестра релизов. */
function createReleaseId() {
  return String(Random(100000000, 999999999)) + '_' + String(Random(100000000, 999999999));
}

/** Создаёт каталоги выпусков, истории, состояния и распаковки. */
function prepareReleaseDirectories() {
  ObtainDirectory(CONFIG.RELEASES.RELEASE_ROOT, true);
  ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'archives'), true);
  ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history'), true);
  ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'state'), true);
  ObtainDirectory(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'staging'), true);
}

/** Ищет карточку библиотеки и проверяет её привязку к файлу. */
function findCodeLibraryRegistration(code, codeUrl) {
  var rows;
  var row;
  var registeredUrl;

  rows = tools.xquery(
    'for $elem in code_librarys where $elem/code = ' + XQueryLiteral(code) +
    " return $elem/Fields('id', 'code', 'code_url', 'is_std')"
  );
  if (ArrayCount(rows) > 1) {
    throw 'Найдено несколько карточек библиотеки с кодом ' + code + '.';
  }
  row = ArrayOptFirstElem(rows);
  if (row == undefined) {
    return {
      exists: false,
      id: '',
      action: 'created'
    };
  }
  if (getRecordValue(row, 'is_std', false) == true) {
    throw 'Стандартную библиотеку ' + code + ' нельзя обновлять через консоль.';
  }
  registeredUrl = getString(getRecordValue(row, 'code_url', ''));
  if (registeredUrl != codeUrl) {
    throw 'Карточка библиотеки ' + code + ' подключена к другому файлу: ' + registeredUrl + '.';
  }
  return {
    exists: true,
    id: getString(row.id),
    action: 'updated'
  };
}

/** Создаёт карточку библиотеки, привязанную к опубликованному файлу. */
function createCodeLibraryRegistration(code, codeUrl) {
  var libraryDoc = tools.new_doc_by_name('code_library', false);
  var libraryTopElem;

  libraryDoc.BindToDb(DefaultDb);
  libraryTopElem = libraryDoc.TopElem;
  libraryTopElem.code = code;
  libraryTopElem.name = 'Библиотека ' + code;
  libraryTopElem.exec_code.code_type = 'js';
  libraryTopElem.exec_code.code_url = codeUrl;
  libraryDoc.Save();
  return getString(libraryDoc.DocID);
}

/** Формирует путь к сохранённому артефакту выпуска. */
function getArchiveUrl(releaseId, suffix) {
  return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'archives'), releaseId + suffix);
}

/** Определяет путь к исходному ZIP или JS по записи выпуска. */
function getReleaseArchiveUrl(record) {
  var releaseId = getString(getRecordValue(record, 'release_id', ''));
  var kind = getString(getRecordValue(record, 'kind', ''));
  var libraryCode;

  if (isSafeReleaseId(releaseId) == false) {
    throw 'В реестре указан недопустимый идентификатор выпуска.';
  }
  if (kind == 'web_project') {
    return getArchiveUrl(releaseId, '.zip');
  }
  if (kind == 'library') {
    libraryCode = getString(getRecordValue(record, 'library_code', ''));
    if (isSafeCode(libraryCode, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
      throw 'В реестре указано недопустимое имя библиотеки.';
    }
    return getArchiveUrl(releaseId, '_' + libraryCode + '.js');
  }
  throw 'В реестре указан неизвестный тип выпуска.';
}

/** Проверяет наличие и состояние сохранённого артефакта выпуска. */
function getArtifactStatus(record) {
  var storedStatus = getString(getRecordValue(record, 'artifact_status', ''));

  if (getString(getRecordValue(record, 'entry_type', '')) != 'release') {
    return 'not_applicable';
  }
  if (storedStatus == 'deleted') {
    return 'deleted';
  }
  try {
    if (tools.file_url_exists(getReleaseArchiveUrl(record)) == true) {
      return 'available';
    }
  } catch (error) {
  }
  return 'deleted';
}

/** Проверяет доступность артефакта для отката. */
function isReleaseArtifactAvailable(record) {
  return getArtifactStatus(record) == 'available';
}

/** Формирует путь к временному каталогу распаковки. */
function getStagingUrl(releaseId) {
  return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'staging'), releaseId);
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Реестр и активные выпуски
// ----------------------------------------------------------------------------
/** Формирует путь к файлу состояния проекта или библиотеки. */
function getStateUrl(kind, targetCode) {
  var prefix;

  if (kind == 'web_project') {
    prefix = 'project_';
  } else if (kind == 'library') {
    prefix = 'library_';
  } else {
    throw 'Неизвестный тип выпуска.';
  }

  return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'state'), prefix + targetCode + '.json');
}

/** Читает идентификатор активного выпуска выбранной цели. */
function getCurrentReleaseIdByTarget(kind, targetCode) {
  var stateUrl;
  var state;

  try {
    stateUrl = getStateUrl(kind, targetCode);
    if (tools.file_url_exists(stateUrl) == false) {
      return '';
    }
    state = readStoredRecord(tools.load_url_text_server(stateUrl));
    return getString(state.GetOptProperty('release_id', ''));
  } catch (error) {
    return '';
  }
}

/** Определяет, является публикация установкой или обновлением. */
function getReleaseOperationType(kind, targetCode) {
  if (getCurrentReleaseIdByTarget(kind, targetCode) != '') {
    return 'update';
  }
  if (kind == 'web_project' && IsDirectory(UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, targetCode))) {
    return 'update';
  }
  return 'publish';
}

/** Формирует путь к файлу истории выпуска. */
function getHistoryUrl(releaseId) {
  return UrlAppendPath(UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history'), releaseId + '.json');
}

/** Сохраняет запись выпуска в файловой истории. */
function saveHistory(record) {
  tools.put_url_text_server(getHistoryUrl(getRecordValue(record, 'release_id', '')), tools.object_to_text(record, 'json'));
}

/** Проверяет формат идентификатора выпуска перед обращением к файлам. */
function isSafeReleaseId(value) {
  return isSafeCode(value, '0123456789_');
}

/** Извлекает код цели из текущего или исторического формата записи. */
function getReleaseTargetCode(record) {
  var kind = getString(getRecordValue(record, 'kind', ''));

  if (kind == 'web_project') {
    return getString(getRecordValue(record, 'project_code', ''));
  }
  if (kind == 'library') {
    return getString(getRecordValue(record, 'library_code', ''));
  }
  throw 'В реестре указан неизвестный тип выпуска.';
}

/** Находит тип данных платформы для реестра выпусков. */
function getReleaseDataTypeId() {
  var row = ArrayOptFirstElem(tools.xquery(
    "for $elem in object_data_types where $elem/code = '" + CONFIG.RELEASES.RELEASE_RECORD_TYPE_CODE +
    "' return $elem/Fields('id')"
  ));

  if (row == undefined || OptInt(row.id) < 1) {
    throw 'Тип данных реестра выпусков не найден.';
  }

  return OptInt(row.id);
}

/** Формирует название карточки выпуска в реестре. */
function getReleaseRecordName(record) {
  var targetCode = getReleaseTargetCode(record);

  if (getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
    getArtifactStatus(record) == 'deleted') {
    return 'Удалённый выпуск ' + targetCode;
  }
  if (getString(getRecordValue(record, 'entry_type', '')) == 'rollback') {
    return 'Откат ' + targetCode + ' к выпуску ' + getString(getRecordValue(record, 'source_release_id', ''));
  }
  if (getString(getRecordValue(record, 'operation_type', '')) == 'update') {
    if (getString(getRecordValue(record, 'kind', '')) == 'web_project') {
      return 'Обновление веб-проекта ' + targetCode;
    }
    return 'Обновление библиотеки ' + targetCode;
  }
  if (getString(getRecordValue(record, 'kind', '')) == 'web_project') {
    return 'Первичная публикация веб-проекта ' + targetCode;
  }
  return 'Первичная публикация библиотеки ' + targetCode;
}

/** Формирует краткое описание выпуска для карточки реестра. */
function getReleaseRecordComment(record) {
  var comment = getString(getRecordValue(record, 'comment', ''));
  var targetCode = getReleaseTargetCode(record);

  if (comment != '') {
    return comment;
  }
  if (getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
    getArtifactStatus(record) == 'deleted') {
    return 'Артефакт выпуска ' + targetCode + ' удалён по политике хранения.';
  }
  if (getString(getRecordValue(record, 'entry_type', '')) == 'rollback') {
    return 'Откат к выпуску ' + getString(getRecordValue(record, 'source_release_id', '')) + ' для ' + targetCode + '.';
  }
  if (getString(getRecordValue(record, 'operation_type', '')) == 'update') {
    return 'Обновление ' + targetCode + '.';
  }
  return 'Первичная публикация ' + targetCode + '.';
}

/** Создаёт карточку выпуска с данными публикации или отката. */
function saveRegistryRecord(record) {
  var docRecord = tools.new_doc_by_name('object_data', false);
  var topElem;

  docRecord.BindToDb(DefaultDb);
  topElem = docRecord.TopElem;
  topElem.code = getRecordValue(record, 'release_id', '');
  topElem.name = getReleaseRecordName(record);
  topElem.object_data_type_id = getReleaseDataTypeId();
  topElem.status_id = 'active';
  topElem.create_date = Date();
  topElem.data_str = tools.object_to_text(record, 'json');
  topElem.comment = getReleaseRecordComment(record);
  docRecord.Save();
  return String(docRecord.DocID);
}

/** Обновляет данные существующей карточки выпуска. */
function updateRegistryRecord(record) {
  var registryObjectId = getString(getRecordValue(record, 'registry_object_id', ''));
  var docRecord;
  var topElem;

  if (OptInt(registryObjectId) == undefined) {
    return false;
  }
  docRecord = tools.open_doc(OptInt(registryObjectId));
  if (docRecord == undefined) {
    return false;
  }
  topElem = docRecord.TopElem;
  topElem.name = getReleaseRecordName(record);
  topElem.comment = getReleaseRecordComment(record);
  topElem.data_str = tools.object_to_text(record, 'json');
  docRecord.Save();
  return true;
}

/** Сохраняет идентификатор и сведения об активном выпуске цели. */
function saveCurrentRelease(record, currentUserId) {
  var targetCode = getReleaseTargetCode(record);
  var state = {
    release_id: getRecordValue(record, 'release_id', ''),
    kind: getRecordValue(record, 'kind', ''),
    target_code: targetCode,
    changed_at: String(Date()),
    actor_id: currentUserId
  };

  tools.put_url_text_server(
    getStateUrl(getRecordValue(record, 'kind', ''), targetCode),
    tools.object_to_text(state, 'json')
  );
}

/** Находит активный выпуск для цели из переданной записи. */
function getCurrentReleaseId(record) {
  return getCurrentReleaseIdByTarget(getRecordValue(record, 'kind', ''), getReleaseTargetCode(record));
}

/** Читает запись выпуска из файловой истории по идентификатору. */
function loadHistoryRecord(releaseId) {
  var historyUrl;
  var record;

  if (isSafeReleaseId(releaseId) == false) {
    throw 'Некорректный идентификатор выпуска.';
  }

  historyUrl = getHistoryUrl(releaseId);
  if (tools.file_url_exists(historyUrl) == false) {
    return undefined;
  }
  record = readStoredRecord(tools.load_url_text_server(historyUrl));
  if (getString(record.GetOptProperty('release_id', '')) != releaseId) {
    throw 'Файл истории выпуска повреждён.';
  }
  return record;
}

/** Ищет выпуск в реестре и при необходимости читает файловую историю. */
function loadReleaseRecord(releaseId) {
  var row;
  var record;

  if (isSafeReleaseId(releaseId) == false) {
    throw 'Некорректный идентификатор выпуска.';
  }

  try {
    row = ArrayOptFirstElem(tools.xquery(
      "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
      " and $elem/code = '" + releaseId + "' return $elem/Fields('id', 'code', 'data_str')"
    ));
  } catch (error) {
    row = undefined;
  }

  if (row != undefined && getString(row.data_str) != '') {
    record = readStoredRecord(row.data_str);
    if (getString(record.GetOptProperty('release_id', '')) != releaseId) {
      throw 'Запись реестра повреждена.';
    }
    record.registry_object_id = getString(row.id);
    return record;
  }

  record = loadHistoryRecord(releaseId);
  if (record == undefined) {
    throw 'Выпуск не найден в реестре и истории.';
  }
  record.registry_object_id = '';
  return record;
}

/** Готовит данные выпуска для таблицы, включая состояние артефакта и возможность отката. */
function getPublicReleaseRecord(record, registryObjectId, currentReleaseId) {
  var targetCode = getReleaseTargetCode(record);
  var artifactStatus = getArtifactStatus(record);
  if (currentReleaseId == undefined) {
    currentReleaseId = getCurrentReleaseId(record);
  }
  var isCurrent = currentReleaseId == getString(getRecordValue(record, 'release_id', ''));

  return {
    release_id: getRecordValue(record, 'release_id', ''),
    registry_object_id: getString(registryObjectId),
    entry_type: getString(getRecordValue(record, 'entry_type', '')),
    operation_type: getString(getRecordValue(record, 'operation_type', '')),
    source_release_id: getString(getRecordValue(record, 'source_release_id', '')),
    kind: getRecordValue(record, 'kind', ''),
    actor_id: getString(getRecordValue(record, 'actor_id', '')),
    created_at: getString(getRecordValue(record, 'created_at', '')),
    source_file: getString(getRecordValue(record, 'source_file', '')),
    comment: getString(getRecordValue(record, 'comment', '')),
    target_code: targetCode,
    code_library_id: getString(getRecordValue(record, 'code_library_id', '')),
    code_library_action: getString(getRecordValue(record, 'code_library_action', '')),
    file_count: OptInt(getRecordValue(record, 'file_count', 0)),
    folder_count: OptInt(getRecordValue(record, 'folder_count', 0)),
    extracted_bytes: OptInt(getRecordValue(record, 'extracted_bytes', 0)),
    artifact_status: artifactStatus,
    artifact_deleted_at: getString(getRecordValue(record, 'artifact_deleted_at', '')),
    is_current: isCurrent,
    can_rollback: getString(getRecordValue(record, 'entry_type', '')) == 'release' &&
      artifactStatus == 'available' && isCurrent == false
  };
}

/** Извлекает значение времени для сортировки записей выпуска. */
function getReleaseSortKey(record) {
  var createdAt = getString(getRecordValue(record, 'created_at', ''));

  if (StrCharCount(createdAt) < 19) {
    return '';
  }
  return StrCharRangePos(createdAt, 6, 10) +
    StrCharRangePos(createdAt, 3, 5) +
    StrCharRangePos(createdAt, 0, 2) +
    StrCharRangePos(createdAt, 11, 13) +
    StrCharRangePos(createdAt, 14, 16) +
    StrCharRangePos(createdAt, 17, 19);
}

/** Вставляет запись в список истории по времени создания. */
function insertReleaseRecordByCreatedAt(records, record) {
  var index;
  var recordKey = getReleaseSortKey(record);

  if (records.length == 0 || recordKey <= getReleaseSortKey(records[records.length - 1])) {
    records.push(record);
    return;
  }
  for (index = 0; index < records.length; index++) {
    if (recordKey > getReleaseSortKey(records[index])) {
      records.splice(index, 0, record);
      return;
    }
  }
  records.push(record);
}

/** Добавляет цель или полную запись выпуска в зависимости от запроса к реестру. */
function addReleaseRegistryItem(result, record, registryObjectId) {
  var kind;
  var targetCode;
  var key;

  if (getString(record.GetOptProperty('release_id', '')) == '' ||
    getString(record.GetOptProperty('entry_type', '')) == '') {
    return;
  }
  kind = getString(getRecordValue(record, 'kind', ''));
  targetCode = getReleaseTargetCode(record);

  if (result.targetsOnly) {
    key = kind + ':' + targetCode;
    if (targetCode != '' && !result.seenTargets.GetOptProperty(key, false)) {
      result.seenTargets.SetProperty(key, true);
      result.items.push({ kind: kind, target_code: targetCode });
    }
  } else if (result.targetCode == '' || (kind == result.kind && targetCode == result.targetCode)) {
    insertReleaseRecordByCreatedAt(
      result.items,
      getPublicReleaseRecord(record, registryObjectId, result.currentReleaseId)
    );
  }
  result.hasRecords = true;
}

/** Добавляет записи из файловой истории при недоступности реестра. */
function listHistoryRecords(result) {
  var historyDirectory = UrlAppendPath(CONFIG.RELEASES.RELEASE_ROOT, 'history');
  var entries;
  var entry;
  var fileName;
  var releaseId;
  var record;

  try {
    entries = ReadDirectory(historyDirectory);
  } catch (error) {
    return;
  }
  for (entry in entries) {
    if (result.limited && result.items.length >= CONFIG.RELEASES.MAX_REGISTRY_ROWS) {
      break;
    }
    if (IsDirectory(entry)) {
      continue;
    }
    fileName = UrlFileName(entry);
    if (StrEnds(fileName, '.json', true) == false) {
      continue;
    }
    releaseId = StrLeftCharRange(fileName, StrCharCount(fileName) - 5);
    if (isSafeReleaseId(releaseId) == false) {
      continue;
    }
    try {
      record = loadHistoryRecord(releaseId);
      if (record != undefined) {
        addReleaseRegistryItem(result, record, '');
      }
    } catch (error) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP malformed history record=' + fileName + ' error=' + error);
    }
  }
}

/** Возвращает список целей, историю одной цели или ограниченную общую выдачу. */
function listReleaseRecords(kind, targetCode, targetsOnly) {
  var rows = [];
  var row;
  var result = {
    items: [],
    seenTargets: {},
    hasRecords: false,
    kind: kind,
    targetCode: targetCode,
    targetsOnly: targetsOnly,
    limited: !targetsOnly && targetCode == '',
    currentReleaseId: undefined
  };

  if (targetCode != '') {
    result.currentReleaseId = getCurrentReleaseIdByTarget(kind, targetCode);
  }
  try {
    rows = tools.xquery(
      "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
      " order by $elem/create_date descending return $elem/Fields('id', 'data_str')"
    );
  } catch (error) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP registry query error=' + error);
  }
  for (row in rows) {
    if (result.limited && result.items.length >= CONFIG.RELEASES.MAX_REGISTRY_ROWS) {
      break;
    }
    try {
      addReleaseRegistryItem(result, readStoredRecord(row.data_str), row.id);
    } catch (error) {
      LogEvent(CONFIG.RELEASES.LOG_NAME, 'SKIP malformed registry record=' + row.id + ' error=' + error);
    }
  }
  if (!result.hasRecords) {
    listHistoryRecords(result);
  }
  return result.items;
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Хранение и очистка артефактов
// ----------------------------------------------------------------------------
/** Читает выпуски одной цели для расчёта срока хранения артефактов. */
function listTargetReleaseRecords(kind, targetCode) {
  var rows = [];
  var records = [];
  var errors = [];
  var row;
  var record;
  var releaseId;

  try {
    rows = tools.xquery(
      "for $elem in object_datas where $elem/object_data_type_id = " + getReleaseDataTypeId() +
      " order by $elem/create_date descending return $elem/Fields('id', 'data_str')"
    );
  } catch (error) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION registry query failed: ' + error);
    return records;
  }

  for (row in rows) {
    try {
      record = readStoredRecord(row.data_str);
      if (getString(getRecordValue(record, 'entry_type', '')) != 'release' ||
        getString(getRecordValue(record, 'kind', '')) != kind ||
        getReleaseTargetCode(record) != targetCode) {
        continue;
      }
      record.registry_object_id = getString(row.id);
      insertReleaseRecordByCreatedAt(records, record);
    } catch (error) {
      releaseId = getString(row.id);
      errors.push(releaseId + ': ' + error);
    }
  }

  if (errors.length > 0) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION skipped registry records: ' + errors.join('; '));
  }
  return records;
}

/** Проверяет наличие строки среди идентификаторов выпусков. */
function arrayContainsString(values, value) {
  var index;

  for (index = 0; index < values.length; index++) {
    if (values[index] == value) {
      return true;
    }
  }
  return false;
}

/** Очищает временный каталог распаковки указанного выпуска. */
function deleteReleaseStaging(releaseId) {
  var stagingUrl;

  if (isSafeReleaseId(releaseId) == false) {
    throw 'Недопустимый идентификатор временной папки.';
  }
  stagingUrl = getStagingUrl(releaseId);
  if (IsDirectory(stagingUrl) == false) {
    return false;
  }
  DeleteDirectory(stagingUrl);
  if (IsDirectory(stagingUrl)) {
    throw 'Временная папка выпуска осталась после удаления.';
  }
  return true;
}

/** Запускает очистку распаковки и записывает сбой очистки в журнал. */
function cleanupStagingAfterDelivery(releaseId) {
  try {
    deleteReleaseStaging(releaseId);
  } catch (error) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'STAGING cleanup failed release=' + releaseId + ' error=' + error);
  }
}

/** Удаляет устаревший артефакт и фиксирует это в истории выпуска. */
function purgeReleaseArtifact(record, currentUserId) {
  var archiveUrl = getReleaseArchiveUrl(record);
  var releaseId = getString(getRecordValue(record, 'release_id', ''));
  var wasDeleted = getString(getRecordValue(record, 'artifact_status', '')) == 'deleted';
  var archiveDeleted = false;
  var stagingDeleted = false;

  if (tools.file_url_exists(archiveUrl) == true) {
    DeleteUrl(archiveUrl);
    if (tools.file_url_exists(archiveUrl) == true) {
      throw 'Архив выпуска остался после удаления.';
    }
    archiveDeleted = true;
  }
  stagingDeleted = deleteReleaseStaging(releaseId);
  if (wasDeleted && archiveDeleted == false && stagingDeleted == false) {
    return false;
  }
  record.artifact_status = 'deleted';
  record.artifact_deleted_at = String(Date());
  record.artifact_deleted_by = currentUserId;
  record.archive = '';
  saveHistory(record);
  if (updateRegistryRecord(record) == false) {
    throw 'Не удалось обновить карточку реестра.';
  }
  return true;
}

/** Сохраняет активный артефакт и ближайшие предыдущие артефакты в пределах лимита. */
function applyRetentionPolicy(kind, targetCode, currentUserId) {
  var records = listTargetReleaseRecords(kind, targetCode);
  var currentReleaseId = getCurrentReleaseIdByTarget(kind, targetCode);
  var keptReleaseIds = [];
  var errors = [];
  var index;
  var record;
  var releaseId;
  var purgedCount = 0;
  var stagingCleanedCount = 0;

  for (index = 0; index < records.length; index++) {
    record = records[index];
    releaseId = getString(getRecordValue(record, 'release_id', ''));
    if (releaseId == currentReleaseId) {
      keptReleaseIds.push(releaseId);
      break;
    }
  }
  for (index = 0; index < records.length && keptReleaseIds.length < CONFIG.RELEASES.MAX_STORED_ARTIFACTS_PER_TARGET; index++) {
    record = records[index];
    releaseId = getString(getRecordValue(record, 'release_id', ''));
    if (arrayContainsString(keptReleaseIds, releaseId) == false &&
      isReleaseArtifactAvailable(record)) {
      keptReleaseIds.push(releaseId);
    }
  }
  for (index = 0; index < records.length; index++) {
    record = records[index];
    releaseId = getString(getRecordValue(record, 'release_id', ''));
    if (arrayContainsString(keptReleaseIds, releaseId)) {
      try {
        if (deleteReleaseStaging(releaseId)) {
          stagingCleanedCount++;
        }
      } catch (error) {
        errors.push(releaseId + ': ' + error);
      }
      continue;
    }
    try {
      if (purgeReleaseArtifact(record, currentUserId)) {
        purgedCount++;
      }
    } catch (error) {
      errors.push(releaseId + ': ' + error);
    }
  }

  if (purgedCount > 0 || stagingCleanedCount > 0) {
    LogEvent(
      CONFIG.RELEASES.LOG_NAME,
      'RETENTION target=' + kind + '/' + targetCode + ' kept=' + keptReleaseIds.length +
      ' purged=' + purgedCount + ' staging_cleaned=' + stagingCleanedCount
    );
  }
  if (errors.length > 0) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'RETENTION failed target=' + kind + '/' + targetCode + ': ' + errors.join('; '));
  }
  return purgedCount;
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Проверка данных и публикация
// ----------------------------------------------------------------------------
/** Проверяет наличие и допустимый размер файла перед декодированием. */
function checkBase64(payload) {
  var base64Data = getString(payload.GetOptProperty('file_base64', ''));

  if (base64Data == '') {
    throw 'Файл не получен.';
  }

  if (StrCharCount(base64Data) > CONFIG.RELEASES.MAX_ARCHIVE_BASE64_CHARS) {
    throw 'Файл превышает лимит 25 МБ.';
  }

  return base64Data;
}

/** Требует явного подтверждения публикации или отката. */
function checkConfirmation(payload) {
  if (getString(payload.GetOptProperty('confirmed', false)) != 'true') {
    throw 'Подтвердите развёртывание перед отправкой.';
  }
}

/** Проверяет и возвращает комментарий к выпуску. */
function readReleaseComment(payload) {
  var comment = Trim(getString(payload.GetOptProperty('comment', '')));

  if (comment == '') {
    throw 'Опишите, что изменилось в выпуске.';
  }
  return comment;
}

/** Находит единственную корневую папку проекта в распакованном ZIP. */
function getSingleProjectRoot(stagingUrl) {
  var entries = ReadDirectory(stagingUrl);
  var rootUrl = '';
  var folderCount = 0;
  var fileCount = 0;
  var entry;
  var projectCode;

  for (entry in entries) {
    if (IsDirectory(entry)) {
      folderCount++;
      rootUrl = entry;
    } else {
      fileCount++;
    }
  }

  if (folderCount != 1 || fileCount != 0) {
    throw 'ZIP должен содержать ровно одну корневую папку проекта и не иметь файлов в корне.';
  }

  projectCode = UrlFileName(rootUrl);
  if (isSafeCode(projectCode, CONFIG.RELEASES.PROJECT_CODE_CHARS) == false) {
    throw 'Недопустимое имя папки проекта. Разрешены латинские буквы, цифры, _ и -; длина до 64 символов.';
  }

  return {
    url: rootUrl,
    code: projectCode
  };
}

/** Проверяет структуру распакованных файлов и ограничения выпуска. */
function inspectTree(sourceUrl, state, depth) {
  var entries;
  var entry;
  var name;
  var entrySize;

  if (depth > CONFIG.RELEASES.MAX_TREE_DEPTH) {
    throw 'Слишком глубокая структура папок в архиве.';
  }

  entries = ReadDirectory(sourceUrl);
  for (entry in entries) {
    name = UrlFileName(entry);
    if (isSafeLeafName(name) == false) {
      throw 'Архив содержит недопустимое имя файла или папки.';
    }

    if (IsDirectory(entry)) {
      state.folders++;
      inspectTree(entry, state, depth + 1);
    } else {
      state.files++;
      if (state.files > CONFIG.RELEASES.MAX_FILES) {
        throw 'В архиве больше 5000 файлов.';
      }

      entrySize = OptInt(UrlFileSize(entry));
      if (entrySize > 0) {
        state.bytes += entrySize;
      }
      if (state.bytes > CONFIG.RELEASES.MAX_EXTRACTED_BYTES) {
        throw 'Распакованный проект превышает лимит 200 МБ.';
      }
    }
  }
}

/** Копирует проверенное дерево файлов в каталог назначения. */
function copyTree(sourceUrl, destinationUrl) {
  var entries = ReadDirectory(sourceUrl);
  var entry;
  var name;
  var destinationEntry;

  for (entry in entries) {
    name = UrlFileName(entry);
    destinationEntry = UrlAppendPath(destinationUrl, name);

    if (IsDirectory(entry)) {
      if (IsDirectory(destinationEntry) == false) {
        CreateDirectory(destinationEntry);
      }
      copyTree(entry, destinationEntry);
    } else {
      tools.copy_url(destinationEntry, entry);
    }
  }
}

/** Публикует проект из ZIP и сохраняет запись выпуска. */
function releaseProject(payload, currentUserId) {
  var comment = readReleaseComment(payload);
  var releaseId = createReleaseId();
  var fileName = getString(payload.GetOptProperty('file_name', ''));
  var base64Data = checkBase64(payload);
  var archiveUrl;
  var stagingUrl;
  var projectRoot;
  var state = { files: 0, folders: 0, bytes: 0 };
  var destinationUrl;
  var record;
  var operationType;

  if (StrEnds(fileName, '.zip', true) == false || isSafeLeafName(fileName) == false) {
    throw 'Для проекта нужен ZIP-архив с корректным именем.';
  }

  prepareReleaseDirectories();
  archiveUrl = getArchiveUrl(releaseId, '.zip');
  stagingUrl = getStagingUrl(releaseId);
  CreateDirectory(stagingUrl);
  PutUrlData(archiveUrl, Base64Decode(base64Data));
  tools.zip_extract(archiveUrl, stagingUrl);

  projectRoot = getSingleProjectRoot(stagingUrl);
  inspectTree(projectRoot.url, state, 0);
  if (state.files < 1) {
    throw 'В папке проекта нет файлов для публикации.';
  }

  operationType = getReleaseOperationType('web_project', projectRoot.code);
  ObtainDirectory(CONFIG.RELEASES.WEB_ROOT, true);
  destinationUrl = UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, projectRoot.code);
  ObtainDirectory(destinationUrl, true);
  copyTree(projectRoot.url, destinationUrl);
  cleanupStagingAfterDelivery(releaseId);

  record = {
    release_id: releaseId,
    entry_type: 'release',
    operation_type: operationType,
    kind: 'web_project',
    actor_id: currentUserId,
    created_at: String(Date()),
    source_file: fileName,
    comment: comment,
    project_code: projectRoot.code,
    target: destinationUrl,
    file_count: state.files,
    folder_count: state.folders,
    extracted_bytes: state.bytes,
    archive: archiveUrl,
    artifact_status: 'available',
    retention_policy: 'keep_latest_2',
    update_policy: 'overwrite_only'
  };
  record.registry_object_id = saveRegistryRecord(record);
  saveHistory(record);
  saveCurrentRelease(record, currentUserId);
  record.retention_purged_count = applyRetentionPolicy('web_project', projectRoot.code, currentUserId);
  LogEvent(CONFIG.RELEASES.LOG_NAME, 'SUCCESS web_project release=' + releaseId + ' actor=' + currentUserId + ' target=' + destinationUrl + ' files=' + state.files + ' purged=' + record.retention_purged_count);

  return record;
}

/** Публикует JS-файл библиотеки, регистрирует её и сохраняет выпуск. */
function releaseLibrary(payload, currentUserId) {
  var comment = readReleaseComment(payload);
  var releaseId = createReleaseId();
  var fileName = getString(payload.GetOptProperty('file_name', ''));
  var base64Data = checkBase64(payload);
  var code;
  var archiveUrl;
  var destinationUrl;
  var record;
  var operationType;
  var libraryRegistration;

  if (StrEnds(fileName, '.js', true) == false || isSafeLeafName(fileName) == false) {
    throw 'Для библиотеки нужен один JS-файл с корректным именем.';
  }

  code = StrLeftCharRange(fileName, StrCharCount(fileName) - 3);
  if (isSafeCode(code, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
    throw 'Недопустимое имя библиотеки. Разрешены латинские буквы, цифры и _; длина до 64 символов.';
  }

  operationType = getReleaseOperationType('library', code);
  prepareReleaseDirectories();
  archiveUrl = getArchiveUrl(releaseId, '_' + code + '.js');
  PutUrlData(archiveUrl, Base64Decode(base64Data));

  ObtainDirectory(CONFIG.RELEASES.LIB_ROOT, true);
  destinationUrl = UrlAppendPath(CONFIG.RELEASES.LIB_ROOT, code + '.js');
  libraryRegistration = findCodeLibraryRegistration(code, destinationUrl);
  tools.copy_url(destinationUrl, archiveUrl);
  if (libraryRegistration.exists == false) {
    libraryRegistration.id = createCodeLibraryRegistration(code, destinationUrl);
  }

  record = {
    release_id: releaseId,
    entry_type: 'release',
    operation_type: operationType,
    kind: 'library',
    actor_id: currentUserId,
    created_at: String(Date()),
    source_file: fileName,
    comment: comment,
    library_code: code,
    code_library_id: libraryRegistration.id,
    code_library_action: libraryRegistration.action,
    target: destinationUrl,
    archive: archiveUrl,
    artifact_status: 'available',
    retention_policy: 'keep_latest_2',
    update_policy: 'replace_file_and_register_code_library'
  };
  record.registry_object_id = saveRegistryRecord(record);
  saveHistory(record);
  saveCurrentRelease(record, currentUserId);
  record.retention_purged_count = applyRetentionPolicy('library', code, currentUserId);
  LogEvent(CONFIG.RELEASES.LOG_NAME, 'SUCCESS library release=' + releaseId + ' actor=' + currentUserId + ' target=' + destinationUrl + ' code_library_id=' + libraryRegistration.id + ' card_action=' + libraryRegistration.action + ' purged=' + record.retention_purged_count);

  return record;
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Откат выпуска
// ----------------------------------------------------------------------------
/** Восстанавливает файлы проекта из сохранённого ZIP. */
function restoreProjectRelease(sourceRecord, operationId) {
  var archiveUrl = getArchiveUrl(getRecordValue(sourceRecord, 'release_id', ''), '.zip');
  var stagingUrl = getStagingUrl(operationId);
  var projectRoot;
  var state = { files: 0, folders: 0, bytes: 0 };
  var destinationUrl;

  if (tools.file_url_exists(archiveUrl) == false) {
    throw 'Архив выбранного выпуска не найден.';
  }

  CreateDirectory(stagingUrl);
  tools.zip_extract(archiveUrl, stagingUrl);
  projectRoot = getSingleProjectRoot(stagingUrl);
  inspectTree(projectRoot.url, state, 0);
  if (state.files < 1 || projectRoot.code != getString(getRecordValue(sourceRecord, 'project_code', ''))) {
    throw 'Архив выпуска не соответствует записи реестра.';
  }

  ObtainDirectory(CONFIG.RELEASES.WEB_ROOT, true);
  destinationUrl = UrlAppendPath(CONFIG.RELEASES.WEB_ROOT, projectRoot.code);
  ObtainDirectory(destinationUrl, true);
  copyTree(projectRoot.url, destinationUrl);

  return {
    target: destinationUrl,
    file_count: state.files,
    folder_count: state.folders,
    extracted_bytes: state.bytes
  };
}

/** Восстанавливает JS-файл библиотеки из сохранённого артефакта. */
function restoreLibraryRelease(sourceRecord) {
  var code = getString(getRecordValue(sourceRecord, 'library_code', ''));
  var archiveUrl;
  var destinationUrl;
  var libraryRegistration;

  if (isSafeCode(code, CONFIG.RELEASES.LIBRARY_CODE_CHARS) == false) {
    throw 'В реестре указано недопустимое имя библиотеки.';
  }

  archiveUrl = getArchiveUrl(getRecordValue(sourceRecord, 'release_id', ''), '_' + code + '.js');
  if (tools.file_url_exists(archiveUrl) == false) {
    throw 'Файл выбранного выпуска не найден.';
  }

  ObtainDirectory(CONFIG.RELEASES.LIB_ROOT, true);
  destinationUrl = UrlAppendPath(CONFIG.RELEASES.LIB_ROOT, code + '.js');
  libraryRegistration = findCodeLibraryRegistration(code, destinationUrl);
  tools.copy_url(destinationUrl, archiveUrl);
  if (libraryRegistration.exists == false) {
    libraryRegistration.id = createCodeLibraryRegistration(code, destinationUrl);
  }

  return {
    target: destinationUrl,
    code_library_id: libraryRegistration.id,
    code_library_action: libraryRegistration.action,
    file_count: 1,
    folder_count: 0,
    extracted_bytes: OptInt(UrlFileSize(archiveUrl))
  };
}

/** Восстанавливает выбранный выпуск и фиксирует отдельную операцию отката. */
function rollbackRelease(payload, currentUserId) {
  var sourceReleaseId = getString(payload.GetOptProperty('release_id', ''));
  var sourceRecord = loadReleaseRecord(sourceReleaseId);
  var operationId = createReleaseId();
  var restored;
  var record;
  var updatePolicy = 'overwrite_only';

  if (getString(getRecordValue(sourceRecord, 'entry_type', '')) != 'release') {
    throw 'Откат возможен только на сохранённый выпуск, а не на операцию отката.';
  }
  if (isReleaseArtifactAvailable(sourceRecord) == false) {
    throw 'Артефакт выбранного выпуска удалён по политике хранения. Откат на него недоступен.';
  }

  prepareReleaseDirectories();
  if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'web_project') {
    restored = restoreProjectRelease(sourceRecord, operationId);
  } else if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'library') {
    restored = restoreLibraryRelease(sourceRecord);
  } else {
    throw 'Выпуск имеет неподдерживаемый тип.';
  }
  cleanupStagingAfterDelivery(operationId);
  if (getString(getRecordValue(sourceRecord, 'kind', '')) == 'library') {
    updatePolicy = 'replace_file_and_register_code_library';
  }

  record = {
    release_id: operationId,
    entry_type: 'rollback',
    source_release_id: getRecordValue(sourceRecord, 'release_id', ''),
    kind: getRecordValue(sourceRecord, 'kind', ''),
    actor_id: currentUserId,
    created_at: String(Date()),
    source_file: getRecordValue(sourceRecord, 'source_file', ''),
    project_code: getRecordValue(sourceRecord, 'project_code', ''),
    library_code: getRecordValue(sourceRecord, 'library_code', ''),
    code_library_id: getRecordValue(restored, 'code_library_id', ''),
    code_library_action: getRecordValue(restored, 'code_library_action', ''),
    target: restored.target,
    file_count: restored.file_count,
    folder_count: restored.folder_count,
    extracted_bytes: restored.extracted_bytes,
    update_policy: updatePolicy
  };
  record.registry_object_id = saveRegistryRecord(record);
  saveHistory(record);
  saveCurrentRelease(sourceRecord, currentUserId);
  record.retention_purged_count = applyRetentionPolicy(
    getString(getRecordValue(sourceRecord, 'kind', '')),
    getReleaseTargetCode(sourceRecord),
    currentUserId
  );
  LogEvent(
    CONFIG.RELEASES.LOG_NAME,
    'SUCCESS rollback operation=' + operationId + ' source=' + getRecordValue(sourceRecord, 'release_id', '') +
    ' actor=' + currentUserId + ' target=' + restored.target + ' purged=' + record.retention_purged_count
  );

  return record;
}

// #endregion
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// #region Запросы консоли релизов
// ----------------------------------------------------------------------------
/** Проверяет сочетание типа и кода перед выдачей истории одной цели. */
function listRequestedReleaseHistory(req) {
  var kind = getString(req.Query.GetOptProperty('kind', ''));
  var targetCode = getString(req.Query.GetOptProperty('target_code', ''));
  var allowedChars;

  if (kind == '' && targetCode == '') {
    return listReleaseRecords('', '', false);
  }
  if (kind == 'web_project') {
    allowedChars = CONFIG.RELEASES.PROJECT_CODE_CHARS;
  } else if (kind == 'library') {
    allowedChars = CONFIG.RELEASES.LIBRARY_CODE_CHARS;
  } else {
    throw HttpError({ code: 400, message: 'Выберите веб-проект или библиотеку.' });
  }
  if (!isSafeCode(targetCode, allowedChars)) {
    throw HttpError({ code: 400, message: 'Указано некорректное имя проекта или библиотеки.' });
  }
  return listReleaseRecords(kind, targetCode, false);
}

/** Проверяет запрос консоли, возвращает реестр или выполняет подтверждённую операцию. */
function handleReleaseRequest(req, method, userId) {
  if (req.Method !== 'POST') {
    throw HttpError({ code: 405, message: 'Используйте POST для запросов консоли релизов.' });
  }
  if (getString(req.Header.GetOptProperty('X-Requested-With', '')) !== 'ProjectReleaseConsole') {
    throw HttpError({ code: 400, message: 'Запрос принимается только из консоли развёртывания.' });
  }

  if (method === 'list_release_targets') {
    return { success: true, targets: listReleaseRecords('', '', true) };
  }
  if (method === 'list_releases') {
    return { success: true, releases: listRequestedReleaseHistory(req) };
  }

  try {
    var payload = tools.read_object(req.Body);
    checkConfirmation(payload);

    var record;
    switch (method) {
      case 'release_project': record = releaseProject(payload, userId); break;
      case 'release_library': record = releaseLibrary(payload, userId); break;
      case 'rollback_release': record = rollbackRelease(payload, userId); break;
    }
    return { success: true, message: 'Операция доставки выполнена.', release: record };
  } catch (error) {
    LogEvent(CONFIG.RELEASES.LOG_NAME, 'FAILED actor=' + userId + ' error=' + error);
    throw HttpError({ code: 422, message: 'Развёртывание не выполнено: ' + error });
  }
}
// #endregion
// ----------------------------------------------------------------------------
// #endregion
// ============================================================================

// ============================================================================
// #region Обработка запросов API
// ============================================================================
/** Обрабатывает запрос с selectedAction для назначения обучения или добавления в группу. */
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

/** Определяет раздел для метода API, проверяет доступ и вызывает обработчик операции. */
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

/** Проверяет авторизацию, читает JSON запроса и формирует JSON-ответ или HTTP-ошибку. */
function main(req, res) {
  if (req.Method === 'OPTIONS') {
    req.SetRespStatus(204, '');
    return;
  }

  var method = req.Query.GetOptProperty('method', '');
  var isReleaseRequest = CONFIG.METHOD_SECTIONS.GetOptProperty(method, 0) === 5;
  if (isReleaseRequest) {
    req.AddRespHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    req.AddRespHeader('Pragma', 'no-cache');
    req.AddRespHeader('X-Content-Type-Options', 'nosniff');
  }
  var body = {};
  var userId;

  try {
    userId = OptInt(req.Session.Env.curUserID, 0);
    if (userId === 0) {
      throw HttpError({ code: 401, message: 'Войдите в систему, чтобы продолжить.' });
    }

    if (isReleaseRequest) {
      requireSectionAccess(userId, 5);
      res.Write(tools.object_to_text(handleReleaseRequest(req, method, getString(userId)), 'json'));
      return;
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
// #endregion
// ============================================================================
%>
