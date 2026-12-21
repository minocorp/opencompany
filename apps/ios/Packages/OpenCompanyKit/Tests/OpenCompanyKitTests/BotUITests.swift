import Foundation
import Testing
@testable import OpenCompanyKit

struct BotUITests {
    private func model(_ json: String) throws -> UIModel {
        let ui = try JSONDecoder.api.decode(BotUI.self, from: Data(json.utf8))
        #expect(ui.isRenderable)
        return UIModel(ui.spec)
    }

    private let approval = """
        {
          "catalog": "opencompany/1",
          "spec": {
            "root": "card",
            "state": { "env": "prod", "count": 3, "reason": "", "items": [], "agree": false },
            "elements": {
              "card": { "type": "Card", "props": { "title": { "$template": "Deploy to ${/env} (${count})" } }, "children": ["form", "warning", "actions"] },
              "form": { "type": "Form", "children": ["reason", "agree"] },
              "reason": { "type": "TextInput", "props": { "label": "Reason", "required": true, "value": { "$bindState": "/reason" } } },
              "agree": { "type": "Checkbox", "props": { "label": "I agree", "checked": { "$bindState": "/agree" } } },
              "warning": { "type": "Text", "props": { "text": "Careful" }, "visible": { "$state": "/env", "eq": "prod" } },
              "actions": { "type": "Actions", "children": ["approve", "add"] },
              "approve": {
                "type": "Button",
                "props": { "label": "Approve", "style": "primary" },
                "on": { "press": [{ "action": "validateForm" }, { "action": "approve", "params": { "reason": { "$state": "/reason" }, "env": "prod" } }] }
              },
              "add": {
                "type": "Button",
                "props": { "label": "Add" },
                "on": { "press": { "action": "pushState", "params": { "statePath": "/items", "value": { "id": "$id", "text": { "$state": "/reason" } }, "clearStatePath": "/reason" } } }
              }
            }
          }
        }
        """

    @Test func resolvesTemplatesAndVisibility() throws {
        var model = try model(approval)
        let card = try #require(model.element("card"))
        #expect(model.text("title", of: card) == "Deploy to prod (3)")
        #expect(model.children(of: "card") == ["form", "warning", "actions"])
        model.set("/env", to: "staging")
        #expect(model.children(of: "card") == ["form", "actions"])
        #expect(model.boundPath("value", of: try #require(model.element("reason"))) == "/reason")
    }

    @Test func validatesRequiredFieldsInTheForm() throws {
        var model = try model(approval)
        let approve = try #require(model.element("approve"))
        #expect(approve.on["press"]?.map(\.action) == ["validateForm", "approve"])
        let validate = try #require(approve.on["press"]?.first)
        let firstPass = model.perform(validate, from: "approve")
        #expect(!firstPass)
        #expect(model.errors["reason"] != nil)
        #expect(model.value(at: "/formValidation/valid") == false)
        model.set("/reason", to: "hotfix")
        let secondPass = model.perform(validate, from: "approve")
        #expect(secondPass)
        #expect(model.errors["reason"] == nil)
        #expect(model.parameters(of: approve.on["press"]![1]) == ["reason": "hotfix", "env": "prod"])
    }

    @Test func pushesAndRemovesState() throws {
        var model = try model(approval)
        model.set("/reason", to: "first")
        let add = try #require(model.element("add")?.on["press"]?.first)
        model.perform(add, from: "add")
        #expect(model.value(at: "/reason") == "")
        let items = try #require(model.value(at: "/items")?.array)
        #expect(items.count == 1)
        #expect(items[0]["text"] == "first")
        #expect(items[0]["id"]?.string?.isEmpty == false)
        model.perform(UIBinding(action: "removeState", params: ["statePath": "/items", "index": 0]), from: "add")
        #expect(model.value(at: "/items") == [])
        model.perform(UIBinding(action: "setState", params: ["statePath": "/nested/0/name", "value": "x"]), from: "add")
        #expect(model.value(at: "/nested/0/name") == "x")
    }

    @Test func evaluatesConditions() throws {
        var model = try model(approval)
        model.set("/a", to: true)
        model.set("/b", to: 0)
        #expect(model.evaluate(["and": [["$state": "/a"], ["not": ["$state": "/b"]]]]))
        #expect(model.evaluate(["or": [["$state": "/b"], ["$state": "/env", "neq": "dev"]]]))
        #expect(!model.evaluate(["$state": "/missing", "eq": .null]))
        #expect(model.evaluate(["$state": "/count", "eq": 3]))
        #expect(model.interpolate("${/count}/${/a}/${/missing}") == "3/true/")
    }

    @Test func fallsBackWhenAComponentIsUnknown() throws {
        let json = #"{"catalog":"opencompany/1","spec":{"root":"a","elements":{"a":{"type":"Chart"}}}}"#
        let ui = try JSONDecoder.api.decode(BotUI.self, from: Data(json.utf8))
        #expect(!ui.isRenderable)
        let broken = try JSONDecoder.api.decode(BotUI.self, from: Data(#"{"catalog":"opencompany/1","spec":7}"#.utf8))
        #expect(!broken.isRenderable)
    }

    @Test func readsToolOutcomes() throws {
        let json = """
            {
              "callId": "0193f5c2-0000-7000-8000-000000000001",
              "status": "completed",
              "result": {
                "content": [{ "type": "text", "text": "Rolled back" }],
                "isError": false,
                "_meta": { "opencompany": {
                  "errors": { "reason": "Too short" },
                  "form": { "title": "Why?", "ui": { "catalog": "opencompany/1", "spec": { "root": "t", "elements": { "t": { "type": "Text", "props": { "text": "x" } } } } } }
                } }
              }
            }
            """
        let outcome = try JSONDecoder.api.decode(ToolOutcome.self, from: Data(json.utf8))
        #expect(outcome.reply == "Rolled back")
        #expect(!outcome.isError)
        #expect(outcome.errors == ["reason": "Too short"])
        #expect(outcome.form?.title == "Why?")
        #expect(outcome.form?.formId == outcome.callId)
        #expect(outcome.form?.ui.isRenderable == true)
    }
}
